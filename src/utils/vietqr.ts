export const SHB_BANK_QR_CONFIG = {
  bankCode: 'SHB',
  bankName: 'Ngân hàng TMCP Sài Gòn - Hà Nội (SHB)',
  bankBin: '970443',
  accountNo: '177667788',
  accountName: 'DOAN TRUNG KIEN',
} as const;

export function sanitizeVietQrText(input: string, maxLen = 50): string {
  if (!input) return '';
  const noDiacritics = input
    .replace(/Đ/g, 'D')
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  return noDiacritics
    .replace(/[^a-zA-Z0-9\s/._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface BuildVietQrParams {
  bankBin?: string;
  accountNo?: string;
  amount?: number;
  addInfo?: string;
}

export function buildVietQrPayload({
  bankBin = SHB_BANK_QR_CONFIG.bankBin,
  accountNo = SHB_BANK_QR_CONFIG.accountNo,
  amount = 0,
  addInfo = '',
}: BuildVietQrParams): string {
  const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
  const cleanInfo = sanitizeVietQrText(addInfo, 50);

  const beneficiaryOrg = tlv('00', bankBin) + tlv('01', accountNo);
  const merchantAccountInfo = tlv('00', 'A000000727') + tlv('01', beneficiaryOrg) + tlv('02', 'QRIBFTTA');

  let payload = '';
  payload += tlv('00', '01');
  payload += tlv('01', cleanAmount > 0 ? '12' : '11');
  payload += tlv('38', merchantAccountInfo);
  payload += tlv('53', '704');
  if (cleanAmount > 0) {
    payload += tlv('54', String(cleanAmount));
  }
  payload += tlv('58', 'VN');
  if (cleanInfo) {
    payload += tlv('62', tlv('08', cleanInfo));
  }

  const payloadWithCrcHeader = `${payload}6304`;
  return `${payloadWithCrcHeader}${crc16Ccitt(payloadWithCrcHeader)}`;
}
