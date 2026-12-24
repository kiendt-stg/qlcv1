import {
  ContractRecord,
  TokenDeviceType,
  TokenInventoryItem,
  TokenInventoryStatus,
} from '../types';
import { getTodayISODate, parseRecordServices } from './formatters';

export interface TokenInventoryStats {
  total: number;
  inStock: number;
  issued: number;
  warranty: number;
  returned: number;
}

export interface TokenReconcileResult {
  nextItems: TokenInventoryItem[];
  deltaDeducted: number;
  deltaReturned: number;
  shortage: number;
  changed: boolean;
}

/**
 * Returns the device count represented by a TokenInventoryItem.
 * Backward-compatible with legacy single-serial items where quantity was omitted (defaults to 1).
 */
export function getTokenItemQty(item: Pick<TokenInventoryItem, 'quantity'>): number {
  const n = Math.round(Number(item.quantity));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

export function getTokenInventoryStats(items: TokenInventoryItem[]): TokenInventoryStats {
  let inStock = 0;
  let issued = 0;
  let warranty = 0;
  let returned = 0;
  for (const item of items) {
    const qty = getTokenItemQty(item);
    if (item.status === 'IN_STOCK') inStock += qty;
    else if (item.status === 'ISSUED') issued += qty;
    else if (item.status === 'WARRANTY') warranty += qty;
    else if (item.status === 'RETURNED') returned += qty;
  }
  return {
    total: inStock + issued + warranty + returned,
    inStock,
    issued,
    warranty,
    returned,
  };
}

export function getTokenInStockCount(items: TokenInventoryItem[]): number {
  let total = 0;
  for (const item of items) {
    if (item.status === 'IN_STOCK') {
      total += getTokenItemQty(item);
    }
  }
  return total;
}

/**
 * Checks whether a service list includes VNPT CA (Chữ ký số USB Token),
 * explicitly excluding SmartCA (ký số từ xa không dùng USB Token).
 */
export function isVnptCaServicesList(services: string[]): boolean {
  return services.some((raw) => {
    const s = (raw || '').trim().toLowerCase();
    if (!s) return false;
    if (/smart[\s-]*ca/i.test(s)) return false;
    return (
      /(?:^|[\s(/\-])vnpt[\s-]*ca(?=$|[\s)/\-])/.test(s) ||
      /chữ\s*ký\s*số|chu\s*ky\s*so/.test(s) ||
      s === 'ca'
    );
  });
}

export function isVnptCaRecord(record: Pick<ContractRecord, 'services' | 'service'>): boolean {
  return isVnptCaServicesList(parseRecordServices(record));
}

/**
 * Returns total quantity already auto-deducted for a given contractId.
 */
export function getAutoDeductedQtyForContract(
  items: TokenInventoryItem[],
  contractId: string
): number {
  if (!contractId) return 0;
  let total = 0;
  for (const item of items) {
    if (item.contractId === contractId && item.status === 'ISSUED' && item.autoDeducted) {
      total += getTokenItemQty(item);
    }
  }
  return total;
}

/**
 * Reconciles Token Inventory when a contract record is created, updated, deleted, or restored.
 * - Only contracts of type VNPT CA with equipmentQty > 0 consume stock automatically.
 * - Deducts FIFO from IN_STOCK batches (prioritizing USB_TOKEN first, then oldest receivedDate).
 * - If equipmentQty is lowered, service changes away from VNPT CA, or contract is deleted,
 *   previously auto-deducted devices are automatically returned to IN_STOCK.
 */
export function reconcileTokenInventoryForRecord(
  items: TokenInventoryItem[],
  record: ContractRecord,
  options?: { deleted?: boolean }
): TokenReconcileResult {
  const targetQty =
    options?.deleted || !isVnptCaRecord(record)
      ? 0
      : Math.max(0, Math.round(Number(record.equipmentQty) || 0));

  const prevAutoQty = getAutoDeductedQtyForContract(items, record.id);
  const nowIso = new Date().toISOString();
  const todayIso = getTodayISODate();

  // No quantity delta — just keep customer metadata in sync on existing auto-deducted rows
  if (targetQty === prevAutoQty) {
    let metaChanged = false;
    const synced = items.map((it) => {
      if (it.contractId === record.id && it.status === 'ISSUED' && it.autoDeducted) {
        const nextName = record.customerName?.trim() || undefined;
        const nextTax = record.taxId?.trim() || undefined;
        if (it.customerName !== nextName || it.customerTaxId !== nextTax) {
          metaChanged = true;
          return {
            ...it,
            customerName: nextName,
            customerTaxId: nextTax,
            updatedAt: nowIso,
          };
        }
      }
      return it;
    });
    return {
      nextItems: metaChanged ? synced : items,
      deltaDeducted: 0,
      deltaReturned: 0,
      shortage: 0,
      changed: metaChanged,
    };
  }

  // Case 1: Need to deduct more devices from IN_STOCK
  if (targetQty > prevAutoQty) {
    const need = targetQty - prevAutoQty;

    // Sort IN_STOCK indices: prefer USB_TOKEN first, then quantity-only batches, then oldest receivedDate
    const candidateIds = items
      .filter((it) => it.status === 'IN_STOCK' && getTokenItemQty(it) > 0)
      .sort((a, b) => {
        const aUsb = a.deviceType === 'USB_TOKEN' ? 0 : 1;
        const bUsb = b.deviceType === 'USB_TOKEN' ? 0 : 1;
        if (aUsb !== bUsb) return aUsb - bUsb;
        return (a.receivedDate || '').localeCompare(b.receivedDate || '');
      })
      .map((it) => it.id);

    let remainingNeed = need;
    let deducted = 0;
    let primaryDeviceType: TokenDeviceType = 'USB_TOKEN';
    let firstReceivedDate = todayIso;
    const deductionsById = new Map<string, number>();

    for (const id of candidateIds) {
      if (remainingNeed <= 0) break;
      const item = items.find((it) => it.id === id);
      if (!item) continue;
      const available = getTokenItemQty(item);
      const take = Math.min(available, remainingNeed);
      if (take > 0) {
        if (deducted === 0) {
          primaryDeviceType = item.deviceType || 'USB_TOKEN';
          firstReceivedDate = item.receivedDate || todayIso;
        }
        deductionsById.set(id, take);
        deducted += take;
        remainingNeed -= take;
      }
    }

    if (deducted === 0) {
      return {
        nextItems: items,
        deltaDeducted: 0,
        deltaReturned: 0,
        shortage: need,
        changed: false,
      };
    }

    const updatedItems: TokenInventoryItem[] = [];
    let mergedIntoExistingAuto = false;

    for (const it of items) {
      const taken = deductionsById.get(it.id);
      if (taken) {
        const left = getTokenItemQty(it) - taken;
        if (left > 0) {
          updatedItems.push({
            ...it,
            quantity: left,
            updatedAt: nowIso,
          });
        }
        // If left === 0, this IN_STOCK batch is fully consumed
        continue;
      }

      if (
        !mergedIntoExistingAuto &&
        it.contractId === record.id &&
        it.status === 'ISSUED' &&
        it.autoDeducted
      ) {
        mergedIntoExistingAuto = true;
        updatedItems.push({
          ...it,
          quantity: getTokenItemQty(it) + deducted,
          customerName: record.customerName?.trim() || it.customerName,
          customerTaxId: record.taxId?.trim() || it.customerTaxId,
          updatedAt: nowIso,
        });
        continue;
      }

      updatedItems.push(it);
    }

    if (!mergedIntoExistingAuto) {
      const servicesLabel = parseRecordServices(record).join(', ') || 'VNPT-CA';
      const newIssued: TokenInventoryItem = {
        id: `tok_auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        serial: '',
        quantity: deducted,
        deviceType: primaryDeviceType,
        status: 'ISSUED',
        receivedDate: firstReceivedDate,
        issuedDate: record.contractDate || todayIso,
        contractId: record.id,
        customerName: record.customerName?.trim() || undefined,
        customerTaxId: record.taxId?.trim() || undefined,
        autoDeducted: true,
        note: `Tự trừ kho từ công việc ${servicesLabel}`,
        updatedAt: nowIso,
      };
      updatedItems.unshift(newIssued);
    }

    return {
      nextItems: updatedItems,
      deltaDeducted: deducted,
      deltaReturned: 0,
      shortage: need - deducted,
      changed: true,
    };
  }

  // Case 2: targetQty < prevAutoQty → return difference back to IN_STOCK
  let toReturn = prevAutoQty - targetQty;
  let actuallyReturned = 0;
  let returnedDeviceType: TokenDeviceType = 'USB_TOKEN';
  let returnedReceivedDate = todayIso;

  const afterReducingIssued: TokenInventoryItem[] = [];
  for (const it of items) {
    if (
      toReturn > 0 &&
      it.contractId === record.id &&
      it.status === 'ISSUED' &&
      it.autoDeducted
    ) {
      const curQty = getTokenItemQty(it);
      const giveBack = Math.min(curQty, toReturn);
      if (actuallyReturned === 0) {
        returnedDeviceType = it.deviceType || 'USB_TOKEN';
        returnedReceivedDate = it.receivedDate || todayIso;
      }
      actuallyReturned += giveBack;
      toReturn -= giveBack;
      const keep = curQty - giveBack;
      if (keep > 0) {
        afterReducingIssued.push({
          ...it,
          quantity: keep,
          customerName: record.customerName?.trim() || it.customerName,
          customerTaxId: record.taxId?.trim() || it.customerTaxId,
          updatedAt: nowIso,
        });
      }
      continue;
    }
    afterReducingIssued.push(it);
  }

  if (actuallyReturned <= 0) {
    return {
      nextItems: items,
      deltaDeducted: 0,
      deltaReturned: 0,
      shortage: 0,
      changed: false,
    };
  }

  // Merge returned quantity back into an existing IN_STOCK quantity-based batch of same type, or create one
  let mergedBack = false;
  const nextItems = afterReducingIssued.map((it) => {
    if (
      !mergedBack &&
      it.status === 'IN_STOCK' &&
      it.deviceType === returnedDeviceType &&
      !(it.serial || '').trim()
    ) {
      mergedBack = true;
      return {
        ...it,
        quantity: getTokenItemQty(it) + actuallyReturned,
        updatedAt: nowIso,
      };
    }
    return it;
  });

  if (!mergedBack) {
    nextItems.unshift({
      id: `tok_ret_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      serial: '',
      quantity: actuallyReturned,
      deviceType: returnedDeviceType,
      status: 'IN_STOCK',
      receivedDate: returnedReceivedDate,
      note: options?.deleted
        ? `Tự hoàn kho do xóa công việc "${record.customerName || ''}"`
        : `Tự hoàn kho do giảm SL thiết bị trên công việc "${record.customerName || ''}"`,
      updatedAt: nowIso,
    });
  }

  return {
    nextItems,
    deltaDeducted: 0,
    deltaReturned: actuallyReturned,
    shortage: 0,
    changed: true,
  };
}

/**
 * Splits or transitions a specific quantity of a TokenInventoryItem to a new status.
 */
export function transitionTokenItemQuantity(
  items: TokenInventoryItem[],
  itemId: string,
  moveQty: number,
  nextStatus: TokenInventoryStatus,
  meta?: {
    contractId?: string;
    customerName?: string;
    customerTaxId?: string;
    note?: string;
  }
): TokenInventoryItem[] {
  const target = items.find((it) => it.id === itemId);
  if (!target) return items;

  const totalQty = getTokenItemQty(target);
  const clampedMove = Math.max(1, Math.min(totalQty, Math.round(moveQty || 1)));
  const remaining = totalQty - clampedMove;
  const nowIso = new Date().toISOString();
  const todayIso = getTodayISODate();

  const transitionedPatch: Partial<TokenInventoryItem> = {
    status: nextStatus,
    quantity: clampedMove,
    updatedAt: nowIso,
    ...(nextStatus === 'ISSUED'
      ? {
          issuedDate: todayIso,
          contractId: meta?.contractId || target.contractId,
          customerName: meta?.customerName || target.customerName,
          customerTaxId: meta?.customerTaxId || target.customerTaxId,
          autoDeducted: false,
        }
      : {}),
    ...(nextStatus === 'RETURNED' ? { returnedDate: todayIso } : {}),
    ...(nextStatus === 'IN_STOCK'
      ? {
          issuedDate: undefined,
          returnedDate: undefined,
          contractId: undefined,
          customerName: undefined,
          customerTaxId: undefined,
          autoDeducted: false,
        }
      : {}),
    ...(meta?.note !== undefined ? { note: meta.note || target.note } : {}),
  };

  if (remaining <= 0) {
    return items.map((it) =>
      it.id === itemId ? { ...it, ...transitionedPatch } : it
    );
  }

  const splitNewItem: TokenInventoryItem = {
    ...target,
    ...transitionedPatch,
    id: `tok_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    serial: '',
  };

  return [
    splitNewItem,
    ...items.map((it) =>
      it.id === itemId ? { ...it, quantity: remaining, updatedAt: nowIso } : it
    ),
  ];
}
