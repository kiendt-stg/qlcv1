import { AccentTheme, ContractRecord, KpiMetricConfig } from './types';

export const DEFAULT_UNIT_HEADER = 'VIỄN THÔNG CẦN THƠ - VNPT NGÃ NĂM';

export const SESSION_STORAGE_KEY = 'vnpt_worklog_active_session_v1';
export const LAST_ACTIVITY_STORAGE_KEY = 'vnpt_last_activity_at_v1';
export const LOCAL_USERS_DB_KEY = 'vnpt_worklog_users_db_v1';
export const THEME_STORAGE_KEY = 'vnpt_theme_mode_v1';
export const ACCENT_THEME_STORAGE_KEY = 'vnpt_accent_theme_v1';
export const DISPLAY_MODE_STORAGE_KEY = 'vnpt_display_mode_v1';
export const CONTRACT_DATE_SORT_STORAGE_KEY = 'vnpt_contract_date_sort_v1';
export const KPI_VISIBLE_STORAGE_KEY = 'vnpt_kpi_visible_v2';
export const KPI_COLLAPSED_STORAGE_KEY = 'vnpt_kpi_collapsed_v1';
export const DASHBOARD_CHARTS_OPEN_KEY = 'vnpt_dashboard_charts_open_v2';
export const COMPACT_FOCUS_MODE_STORAGE_KEY = 'vnpt_compact_focus_mode_v1';
export const PENDING_SYNC_QUEUE_KEY = 'vnpt_pending_cloud_sync_v1';

export interface AccentThemeOption {
  id: AccentTheme;
  label: string;
  swatch: string;
  swatchDark: string;
  description: string;
}

export const ACCENT_THEME_OPTIONS: AccentThemeOption[] = [
  {
    id: 'vnpt',
    label: 'Xanh VNPT',
    swatch: '#005aab',
    swatchDark: '#3b82f6',
    description: 'Mặc định thương hiệu VNPT',
  },
  {
    id: 'slate',
    label: 'Xám Tối Giản',
    swatch: '#1e293b',
    swatchDark: '#94a3b8',
    description: 'Trung tính, thanh lịch cho văn phòng',
  },
  {
    id: 'emerald',
    label: 'Xanh Ngọc',
    swatch: '#047857',
    swatchDark: '#10b981',
    description: 'Dịu mắt khi làm việc nhiều giờ',
  },
  {
    id: 'indigo',
    label: 'Chàm Đậm',
    swatch: '#3730a3',
    swatchDark: '#6366f1',
    description: 'Hiện đại, nổi bật số liệu',
  },
];

export const MAX_REGULAR_USERS = 10;
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const ADMIN_SUPPORT_PHONE = '0886307040';
export const IDLE_LOGOUT_TIMEOUT_MS = 60 * 60 * 1000;
export const DELETED_USER_TTL_MS = 12 * 60 * 60 * 1000;
export const TRASH_RECORD_TTL_MS = 24 * 60 * 60 * 1000;
export const ONLINE_ACTIVE_WINDOW_MS = 2 * 60 * 1000;
export const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;

export const DEFAULT_SERVICES: string[] = [
  'VNPT-CA (Chữ ký số)',
  'VNPT-Invoice (Hóa đơn điện tử)',
  'VNPT-BHXH (Bảo hiểm xã hội)',
  'VNPT-SmartCA (Ký số từ xa)',
  'VNPT-eContract (Hợp đồng điện tử)',
  'VNPT-HKD (Hộ kinh doanh)',
  'VNPT-HIS / Y tế',
  'VNPT-Edu / Giáo dục',
  'Internet FiberVNN / Truyền số liệu',
  'VNPT Cloud / VPS / Hosting',
];

export const DEFAULT_DOC_STATUSES: string[] = [
  'Đủ hồ sơ',
  'Thiếu hồ sơ',
  'Chờ ký số',
  'Đã bàn giao',
];

export const KPI_METRICS_CONFIG: KpiMetricConfig[] = [
  { id: 'totalFeePreTax', label: 'Doanh thu dịch vụ (Trước thuế)', badgeColor: 'blue', defaultVisible: true },
  { id: 'totalFeeAfterTax', label: 'Doanh thu dịch vụ (Sau thuế)', badgeColor: 'indigo', defaultVisible: false },
  { id: 'unbilledAmount', label: 'Chưa xuất hóa đơn (Sau thuế)', badgeColor: 'red', defaultVisible: true },
  { id: 'unpaidAmount', label: 'Công nợ chưa thu (Sau thuế)', badgeColor: 'amber', defaultVisible: true },
  { id: 'paidAmount', label: 'Đã thanh toán (Sau thuế)', badgeColor: 'emerald', defaultVisible: false },
  { id: 'totalEquipFeePreTax', label: 'Doanh thu thiết bị', badgeColor: 'purple', defaultVisible: false },
  { id: 'totalEquipQty', label: 'Số lượng thiết bị', badgeColor: 'slate', defaultVisible: false },
  { id: 'unitSalaryTotal', label: 'Tổng lương đơn giá', badgeColor: 'indigo', defaultVisible: false },
  { id: 'commissionTotal', label: 'Tổng hoa hồng', badgeColor: 'emerald', defaultVisible: false },
  { id: 'netSalaryTotal', label: 'Tổng thu nhập thực nhận', badgeColor: 'emerald', defaultVisible: true },
];

export const DEFAULT_ZALO_TEMPLATE =
  'Kính gửi Quý khách {TEN_KH} (MST: {MST}). Dịch vụ {DICH_VU} (Mã TB: {MA_TB}) của Quý khách sẽ hết hạn vào ngày {NGAY_HET_HAN}. VNPT xin thông báo để Quý khách kịp thời gia hạn, tránh gián đoạn sử dụng. Trân trọng cảm ơn!';

export function createSampleRecords(): ContractRecord[] {
  const today = new Date().toISOString().slice(0, 10);
  return [
    {
      id: 'rec_sample_1',
      contractDate: today,
      docStatus: 'Đủ hồ sơ',
      paymentCode: 'STG-LD/00287976',
      subscriberCode: 'ca001vnpt',
      services: ['VNPT-CA (Chữ ký số)'],
      service: 'VNPT-CA (Chữ ký số)',
      taxId: '1801234567',
      customerName: 'Công ty TNHH Giải Pháp Công Nghệ Mekong',
      cycleMonths: 36,
      packageName: 'CA-3 năm + Token',
      feePreTax: 2100000,
      equipmentFee: 300000,
      equipmentQty: 1,
      invoiceDate: today,
      invoiceNo: '0001245',
      paymentDate: '',
      unitSalaryPct: 10,
      commissionPct: 15,
      note: 'Khách hàng gia hạn gói 3 năm',
    },
    {
      id: 'rec_sample_2',
      contractDate: today,
      docStatus: 'Chờ ký số',
      paymentCode: 'STG-LD/00288102',
      subscriberCode: 'hddt009vnpt',
      services: ['VNPT-Invoice (Hóa đơn điện tử)'],
      service: 'VNPT-Invoice (Hóa đơn điện tử)',
      taxId: '1809876543',
      customerName: 'Doanh Nghiệp Tư Nhân Thương Mại Cần Thơ',
      cycleMonths: 12,
      packageName: 'HDDT 500 số',
      feePreTax: 850000,
      equipmentFee: 0,
      equipmentQty: 0,
      invoiceDate: '',
      invoiceNo: '',
      paymentDate: '',
      unitSalaryPct: 10,
      commissionPct: 12,
      note: 'Đang chờ khách duyệt mẫu hóa đơn',
    },
  ];
}
