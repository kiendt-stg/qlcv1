export interface ContractAttachment {
  id: string;
  kind: 'image' | 'file' | 'link';
  name: string;
  url: string;
  category?: 'UNC' | 'Hồ sơ / ĐKKD' | 'Khác';
  mimeType?: string;
  sizeBytes?: number;
  addedAt: string;
}

export interface ContractRecord {
  id: string;
  contractDate: string;
  docStatus: string;
  paymentCode: string;
  subscriberCode: string;
  services: string[];
  service: string;
  taxId: string;
  customerName: string;
  customerAddress?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerWebsite?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  authorizationDoc?: string;
  contractNumber?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  registrationType?: 'NEW' | 'RENEW';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  cycleMonths: number;
  serviceQty?: number;
  packageName: string;
  feePreTax: number;
  taxRatePct?: number;
  serviceTaxOverride?: number;
  equipmentFee: number;
  equipmentQty: number;
  invoiceDate: string;
  invoiceNo: string;
  paymentDate: string;
  unitSalaryPct: number;
  commissionPct: number;
  note: string;
  customerLat?: number;
  customerLng?: number;
  customerLocationNote?: string;
  serviceSerial?: string;
  serviceAccount?: string;
  servicePassword?: string;
  servicePortalUrl?: string;
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  preferredTemplateId?: string;
  attachments?: ContractAttachment[];
  updatedAt?: string;
}

export type TokenDeviceType = 'USB_TOKEN' | 'SIM_CA' | 'SMART_CA_CARD' | 'OTHER';
export type TokenInventoryStatus = 'IN_STOCK' | 'ISSUED' | 'WARRANTY' | 'RETURNED';

export interface TokenInventoryItem {
  id: string;
  serial?: string;
  quantity?: number;
  deviceType: TokenDeviceType;
  label?: string;
  status: TokenInventoryStatus;
  receivedDate: string;
  issuedDate?: string;
  returnedDate?: string;
  customerName?: string;
  customerTaxId?: string;
  contractId?: string;
  autoDeducted?: boolean;
  note?: string;
  updatedAt: string;
}

export interface TrashedContractRecord {
  record: ContractRecord;
  deletedAt: string;
}

export interface UserProfile {
  displayName?: string;
  employeeCode: string;
  phoneNumber: string;
  jobTitle: string;
  workplace: string;
  unitHeader: string;
  approverTitle: string;
  approverJobTitle: string;
  approverName: string;
  preparerSignatureDataUrl?: string;
  preparerSignatureSigned?: boolean;
}

export type AuditActionCategory =
  | 'contract'
  | 'payment'
  | 'trash'
  | 'period'
  | 'account'
  | 'security'
  | 'config';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorUsername: string;
  actorDisplayName: string;
  targetUsername: string;
  targetDisplayName?: string;
  category: AuditActionCategory;
  action: string;
  summary: string;
  details?: string;
}

export interface PairedTelegramChatEntry {
  chatId: string;
  title: string;
  username: string;
  pairedAt: string;
  ownerUsername?: string;
}

export interface UserAccountData extends UserProfile {
  username: string;
  displayName: string;
  email?: string;
  password?: string;
  role?: 'admin' | 'member' | string;
  mustChangePassword?: boolean;
  passwordResetReason?: 'admin_default' | 'forgot_password' | 'admin_reset' | string;
  passwordResetAt?: string;
  failedLoginAttempts?: number;
  isLocked?: boolean;
  lockedAt?: string;
  lockedUntil?: string;
  records: ContractRecord[];
  trashedRecords?: TrashedContractRecord[];
  savedCustomers?: SavedCustomerEntry[];
  tokenInventory?: TokenInventoryItem[];
  pairedTelegramChats?: PairedTelegramChatEntry[];
  services: string[];
  docStatuses: string[];
  lockedPeriods: Record<string, boolean>;
  monthlyTarget?: number;
  googleClientId?: string;
  lastActiveAt?: string;
  sessionStartedAt?: string;
  deletedAt?: string | null;
  auditLogs?: AuditLogEntry[];
  createdAt?: string;
  updatedAt?: string;
}

export interface RecordMetrics {
  unitFeePreTax: number;
  serviceQty: number;
  feePreTax: number;
  taxRatePct: number;
  serviceTaxAmount: number;
  isManualTaxAmount: boolean;
  equipFeePreTax: number;
  equipQty: number;
  serviceAfterTax: number;
  equipAfterTax: number;
  feeAfterTax: number;
  hasInvoiceDate: boolean;
  isPaid: boolean;
  contractMonth: string;
  invoiceMonth: string;
  paymentMonth: string;
  unitSalaryPct: number;
  commissionPct: number;
  unitSalaryAmount: number;
  commissionAmount: number;
  netIncomeAmount: number;
  periodRole:
    | 'ALL'
    | 'CURRENT_MONTH_CONTRACT'
    | 'PRIOR_MONTH_PAID_NOW'
    | 'PRIOR_MONTH_UNPAID'
    | 'OUTSIDE';
  rowClass: string;
  cardClass: string;
  statusLabel: string;
}

export interface RenewalInfo {
  hasCycle: boolean;
  expiryISO: string;
  expiryVN: string;
  daysLeft: number | null;
  status: 'NONE' | 'EXPIRED' | 'EXPIRING_60' | 'ACTIVE';
}

export type KpiMetricId =
  | 'totalFeePreTax'
  | 'totalFeeAfterTax'
  | 'unbilledAmount'
  | 'unpaidAmount'
  | 'paidAmount'
  | 'totalEquipFeePreTax'
  | 'totalEquipQty'
  | 'unitSalaryTotal'
  | 'commissionTotal'
  | 'netSalaryTotal';

export interface KpiMetricConfig {
  id: KpiMetricId;
  label: string;
  badgeColor: 'blue' | 'indigo' | 'red' | 'amber' | 'emerald' | 'purple' | 'slate';
  defaultVisible: boolean;
}

export interface KpiTotals {
  count: number;
  billedCount: number;
  totalServiceQty: number;
  totalFeePreTax: number;
  totalServiceTax: number;
  totalFeeAfterTax: number;
  totalEquipFeePreTax: number;
  totalEquipQty: number;
  unbilledAmount: number;
  unpaidAmount: number;
  paidAmount: number;
  unitSalaryTotal: number;
  commissionTotal: number;
  netSalaryTotal: number;
}

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

export type DisplayMode = 'table' | 'card';
export type ThemeMode = 'light' | 'dark';
export type AccentTheme = 'vnpt' | 'slate' | 'emerald' | 'indigo';
export type WorkspaceMenu =
  | 'records'
  | 'quotes'
  | 'templates'
  | 'generatedContracts'
  | 'aiAssistant'
  | 'draftInvoice';

export interface SavedCustomerEntry {
  id: string;
  customerName: string;
  taxId: string;
  customerAddress?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerWebsite?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  authorizationDoc?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  customerLat?: number;
  customerLng?: number;
  customerLocationNote?: string;
  onebssCustomerCode?: string;
  note?: string;
  attachments?: ContractAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDirectoryItem {
  id?: string;
  taxId: string;
  customerName: string;
  customerAddress?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerWebsite?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  authorizationDoc?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  customerLat?: number;
  customerLng?: number;
  customerLocationNote?: string;
  onebssCustomerCode?: string;
  note?: string;
  contractCount: number;
  lastDate: string;
  lastServices: string[];
  savedAttachments?: ContractAttachment[];
  fromSavedDirectory?: boolean;
}
