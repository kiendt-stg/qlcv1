export type CustomWordDocKind =
  | 'CONTRACT'
  | 'HANDOVER'
  | 'LIQUIDATION'
  | 'APPENDIX'
  | 'DRAFT_INVOICE';

export interface WordMergeTagItem {
  tag: string;
  label: string;
  example: string;
}

export interface WordMergeTagGroup {
  groupTitle: string;
  items: WordMergeTagItem[];
}

export const WORD_MERGE_TAG_GROUPS: WordMergeTagGroup[] = [
  {
    groupTitle: 'Ô tích tự động ☑ / ☐ (Xóa ô ☐ cũ trong Word rồi dán mã vào)',
    items: [
      { tag: '{tick_to_chuc}', label: 'BM 01: ☐ Tổ chức', example: '☐' },
      { tag: '{tick_ca_nhan_tc}', label: 'BM 01: ☐ Cá nhân thuộc tổ chức - doanh nghiệp', example: '☑' },
      { tag: '{tick_ca_nhan}', label: 'BM 01: ☐ Cá nhân', example: '☐' },
      { tag: '{tick_cap_moi}', label: 'BM 01: ☐ Cấp mới', example: '☑' },
      { tag: '{tick_gia_han}', label: 'BM 01: ☐ Gia hạn', example: '☐' },
      { tag: '{tick_vnpt_ca}', label: 'Mục III.1: ☐ VNPT-CA (Token/HSM)', example: '☑' },
      { tag: '{tick_smartca}', label: 'Mục III.1: ☐ VNPT SmartCA', example: '☐' },
      { tag: '{tick_vnpt_tao_khoa}', label: 'Mục III.3.1: ☐ VNPT tạo cặp khóa & CSR', example: '☑' },
      { tag: '{tick_kh_tu_tao}', label: 'Mục III.3.1: ☐ Khách hàng tự tạo cặp khóa', example: '☐' },
      { tag: '{tick_1_nam}', label: 'Mục III.2: ☐ Gói cước 1 năm (12T)', example: '☑' },
      { tag: '{tick_2_nam}', label: 'Mục III.2: ☐ Gói cước 2 năm (24T)', example: '☐' },
      { tag: '{tick_3_nam}', label: 'Mục III.2: ☐ Gói cước 3 năm (36T)', example: '☐' },
      { tag: '{tick_thang_khac}', label: 'Mục III.2: ☐ Gói cước ... tháng khác', example: '☐' },
      { tag: '{so_thang_khac}', label: 'Mục III.2: Số tháng lẻ (điền chỗ ...... tháng)', example: '6' },
      { tag: '{tick_smartca_tc_cb}', label: 'Mục III.3.2 SmartCA Tổ chức: Cơ bản 500 lượt', example: '☐' },
      { tag: '{tick_smartca_tc_nc}', label: 'Mục III.3.2 SmartCA Tổ chức: Nâng cao 10.000 lượt', example: '☐' },
      { tag: '{tick_smartca_cn_cb}', label: 'Mục III.3.2 SmartCA Cá nhân: Cơ bản 500 lượt', example: '☐' },
      { tag: '{tick_smartca_cn_nc}', label: 'Mục III.3.2 SmartCA Cá nhân: Nâng cao 10.000 lượt', example: '☐' },
      { tag: '{tick_smartca_1lan}', label: 'Mục III.3.2 SmartCA: Dùng 01 lần - 10 lượt ký', example: '☐' },
    ],
  },
  {
    groupTitle: 'Thông tin Bên A (Khách hàng)',
    items: [
      { tag: '{ten_khach_hang}', label: 'Tên khách hàng / Công ty', example: 'Công ty TNHH ABC' },
      { tag: '{ten_khach_hang_hoa}', label: 'Tên khách hàng IN HOA', example: 'CÔNG TY TNHH ABC' },
      { tag: '{mst}', label: 'Mã số thuế / Số CCCD', example: '1801234567' },
      { tag: '{dia_chi}', label: 'Địa chỉ trụ sở / lắp đặt', example: 'Số 02 Nguyễn Trãi, Cần Thơ' },
      { tag: '{nguoi_dai_dien}', label: 'Người đại diện ký', example: 'Nguyễn Văn A' },
      { tag: '{chuc_vu}', label: 'Chức vụ người đại diện', example: 'Giám đốc' },
      { tag: '{cccd_dai_dien}', label: 'Số CCCD / Hộ chiếu người đại diện', example: '094090013236' },
      { tag: '{ngay_cap_cccd}', label: 'Ngày cấp CCCD người đại diện', example: '15/08/2021' },
      { tag: '{noi_cap_cccd}', label: 'Nơi cấp CCCD người đại diện', example: 'Cục CSQLHC về TTXH' },
      { tag: '{sdt_kh}', label: 'Số điện thoại khách hàng', example: '0918123456' },
      { tag: '{email_kh}', label: 'Email khách hàng', example: 'ketoan@abc.vn' },
      { tag: '{website_kh}', label: 'Website khách hàng (nếu có)', example: 'abc.vn' },
      { tag: '{stk_kh}', label: 'Số tài khoản ngân hàng Bên A', example: '1012345678' },
      { tag: '{ngan_hang_kh}', label: 'Tại Ngân hàng (Bên A)', example: 'Vietcombank Cần Thơ' },
      { tag: '{so_dkdn}', label: 'Số GCN ĐKDN / ĐKHKD / QĐ thành lập', example: '2200822628' },
      { tag: '{giay_uy_quyen}', label: 'Theo giấy ủy quyền số (nếu có)', example: '01/GUQ-2026' },
      { tag: '{ten_dau_moi}', label: 'Mục V: Họ tên đầu mối nhận bàn giao', example: 'Nguyễn Minh Khá' },
      { tag: '{chuc_vu_dau_moi}', label: 'Mục V: Chức vụ đầu mối bàn giao', example: 'Giám đốc' },
      { tag: '{cccd_dau_moi}', label: 'Mục V: Số CCCD đầu mối bàn giao', example: '094090013236' },
      { tag: '{ngay_cap_cccd_dau_moi}', label: 'Mục V: Ngày cấp CCCD đầu mối bàn giao', example: '15/08/2021' },
      { tag: '{sdt_dau_moi}', label: 'Mục V: SĐT đầu mối bàn giao', example: '0946474939' },
      { tag: '{email_dau_moi}', label: 'Mục V: Email nhận bàn giao tài khoản', example: 'ketoan@abc.vn' },
    ],
  },
  {
    groupTitle: 'Hợp đồng, Dịch vụ & Giá trị',
    items: [
      { tag: '{so_hop_dong}', label: 'Số hợp đồng / văn bản', example: '261209-56M/VNPT-VNP-CTO-NNM/HD VNPTCA' },
      { tag: '{ngay_lap}', label: 'Ngày lập (dd/mm/yyyy)', example: '09/12/2026' },
      { tag: '{ngay_thang_nam}', label: 'Địa danh, ngày... tháng... năm...', example: 'Cần Thơ, ngày 09 tháng 12 năm 2026' },
      { tag: '{ngay}', label: 'Ngày (2 chữ số)', example: '09' },
      { tag: '{thang}', label: 'Tháng (2 chữ số)', example: '12' },
      { tag: '{nam}', label: 'Năm (4 chữ số)', example: '2026' },
      { tag: '{dich_vu}', label: 'Tên dịch vụ đăng ký', example: 'VNPT-CA' },
      { tag: '{goi_cuoc}', label: 'Tên gói cước', example: 'CA-12T' },
      { tag: '{ma_thue_bao}', label: 'Mã thuê bao / User', example: 'cantho_ca_001' },
      { tag: '{ma_thanh_toan}', label: 'Mã thanh toán', example: 'TT18012345' },
      { tag: '{chu_ky}', label: 'Chu kỳ sử dụng', example: '12 tháng' },
      { tag: '{ngay_het_han}', label: 'Ngày hết hạn dự kiến', example: '09/12/2027' },
      { tag: '{so_luong_dv}', label: 'Số lượng dịch vụ', example: '2' },
      { tag: '{don_gia_dv_so}', label: 'Đơn giá dịch vụ trước thuế (chỉ số)', example: '750.000' },
      { tag: '{tien_truoc_thue}', label: 'Thành tiền dịch vụ trước thuế (có đ)', example: '1.500.000 đ' },
      { tag: '{tien_truoc_thue_so}', label: 'Thành tiền dịch vụ trước thuế (chỉ số)', example: '1.500.000' },
      { tag: '{don_gia_tb_so}', label: 'Đơn giá thiết bị trước thuế (chỉ số)', example: '500.000' },
      { tag: '{phi_thiet_bi}', label: 'Phí thiết bị trước thuế', example: '500.000 đ' },
      { tag: '{phi_thiet_bi_so}', label: 'Phí thiết bị trước thuế (chỉ số)', example: '500.000' },
      { tag: '{so_luong_thiet_bi}', label: 'Số lượng thiết bị / Token', example: '1' },
      { tag: '{tien_vat_dv_so}', label: 'Tiền VAT riêng dịch vụ (chỉ số)', example: '120.000' },
      { tag: '{tong_dv_sau_thue_so}', label: 'Cộng tiền dịch vụ sau VAT (chỉ số)', example: '1.620.000' },
      { tag: '{tien_vat_tb_so}', label: 'Tiền VAT riêng thiết bị (chỉ số)', example: '40.000' },
      { tag: '{tong_tb_sau_thue_so}', label: 'Cộng tiền thiết bị sau VAT (chỉ số)', example: '540.000' },
      { tag: '{thue_suat}', label: 'Thuế suất VAT (%) áp dụng', example: '8%' },
      { tag: '{tien_vat}', label: 'Tổng tiền thuế VAT (có đ)', example: '160.000 đ' },
      { tag: '{tien_vat_so}', label: 'Tổng tiền thuế VAT (chỉ số)', example: '160.000' },
      { tag: '{tong_sau_thue}', label: 'Tổng cộng thanh toán (đã VAT)', example: '2.160.000 đ' },
      { tag: '{tong_sau_thue_so}', label: 'Tổng cộng thanh toán (chỉ số)', example: '2.160.000' },
      { tag: '{tien_bang_chu}', label: 'Số tiền bằng chữ', example: 'Hai triệu một trăm sáu mươi nghìn đồng chẵn./.' },
      { tag: '{#ds_hang_muc}', label: 'Mở vòng lặp dòng bảng thanh toán (kết thúc bằng {/ds_hang_muc})', example: '{stt}, {ten}, {dvt}, {so_luong}, {don_gia}, {thanh_tien}, {tien_vat}, {cong}' },
      { tag: '{cts_ho_ten}', label: 'BM 02: Họ tên cá nhân cấp CTS', example: 'Nguyễn Minh Khá' },
      { tag: '{cts_cccd}', label: 'BM 02: CCCD cá nhân cấp CTS', example: '094090013236' },
      { tag: '{cts_ngay_cap}', label: 'BM 02: Ngày cấp CCCD cá nhân CTS', example: '15/08/2021' },
      { tag: '{cts_noi_cap}', label: 'BM 02: Nơi cấp CCCD cá nhân CTS', example: 'Cục CSQLHC về TTXH' },
      { tag: '{so_hoa_don}', label: 'Số hóa đơn GTGT', example: '0001234' },
      { tag: '{ngay_hoa_don}', label: 'Ngày xuất hóa đơn', example: '09/12/2026' },
      { tag: '{noi_dung_ck}', label: 'Nội dung chuyển khoản', example: 'TT18012345 HD 0001234' },
      { tag: '{ghi_chu}', label: 'Ghi chú hợp đồng / bàn giao', example: 'Gia hạn chữ ký số' },
    ],
  },
  {
    groupTitle: 'Thông tin Bên B (VNPT & Nhân viên)',
    items: [
      { tag: '{don_vi}', label: 'Tên đơn vị VNPT', example: 'VNPT CẦN THƠ' },
      { tag: '{noi_lam_viec}', label: 'Địa chỉ giao dịch / đơn vị', example: 'Số 02 Nguyễn Trãi, Ninh Kiều' },
      { tag: '{nguoi_ky_b}', label: 'Người đại diện ký Bên B', example: 'Trần Văn B' },
      { tag: '{chuc_vu_ky_b}', label: 'Chức vụ người ký Bên B', example: 'Phó Giám đốc' },
      { tag: '{nguoi_lap}', label: 'Tên chuyên viên lập hồ sơ', example: 'Lê Minh C' },
      { tag: '{ma_nv}', label: 'Mã nhân viên', example: 'CT0123' },
      { tag: '{chuc_danh_nv}', label: 'Chức danh nhân viên', example: 'Chuyên viên Kinh doanh' },
      { tag: '{sdt_nv}', label: 'Số điện thoại nhân viên', example: '0912345678' },
      { tag: '{stk_vnpt}', label: 'Số tài khoản SHB VNPT', example: '1019885655' },
      { tag: '{ngan_hang_vnpt}', label: 'Ngân hàng thụ hưởng', example: 'SHB - Chi nhánh Cần Thơ' },
    ],
  },
  {
    groupTitle: 'Biên bản bàn giao dịch vụ CA (Chữ ký số)',
    items: [
      { tag: '{serial_token}', label: 'Số Serial USB Token / thiết bị CA', example: 'VNPT2600123456' },
      { tag: '{ma_yeu_cau}', label: 'Mã yêu cầu / Mã đơn cấp CTS', example: 'YC-CA-2026-0091' },
      { tag: '{ten_chung_thu}', label: 'Tên chủ thể trên Chứng thư số (CN)', example: 'CÔNG TY TNHH ABC' },
      { tag: '{loai_thiet_bi}', label: 'Loại thiết bị (USB Token / SmartCA / HSM)', example: 'USB Token PKI' },
      { tag: '{so_luong_token}', label: 'Số lượng USB Token bàn giao', example: '1' },
      { tag: '{ngay_ban_giao}', label: 'Ngày bàn giao dịch vụ CA', example: '15/12/2026' },
      { tag: '{ngay_hieu_luc}', label: 'Ngày hiệu lực / kích hoạt CTS', example: '15/12/2026' },
      { tag: '{hinh_thuc_ban_giao}', label: 'Hình thức (Cấp mới / Gia hạn / Chuyển đổi)', example: 'Cấp mới' },
      { tag: '{nguoi_nhan}', label: 'Họ tên người nhận bàn giao CA', example: 'Nguyễn Văn A' },
      { tag: '{cccd_nguoi_nhan}', label: 'Số CCCD người nhận bàn giao', example: '094090013236' },
      { tag: '{sdt_nguoi_nhan}', label: 'SĐT người nhận bàn giao', example: '0918123456' },
      { tag: '{email_nguoi_nhan}', label: 'Email nhận bàn giao & tài khoản CA', example: 'ketoan@abc.vn' },
      { tag: '{noi_ban_giao}', label: 'Địa điểm bàn giao thực tế', example: 'Số 02 Nguyễn Trãi, Cần Thơ' },
      { tag: '{nguoi_ban_giao}', label: 'Chuyên viên / Kỹ thuật VNPT bàn giao', example: 'Lê Minh C' },
    ],
  },
  {
    groupTitle: 'Biên bản thanh lý hợp đồng',
    items: [
      { tag: '{so_hop_dong_goc}', label: 'Số hợp đồng gốc cần thanh lý', example: '01/2025/VNPT-HĐ' },
      { tag: '{ngay_ky_hd_goc}', label: 'Ngày ký hợp đồng gốc', example: '15/12/2025' },
      { tag: '{ngay_thanh_ly}', label: 'Ngày lập biên bản thanh lý', example: '15/12/2026' },
      { tag: '{ly_do_thanh_ly}', label: 'Lý do thanh lý hợp đồng', example: 'Hai bên đã hoàn thành đầy đủ nghĩa vụ hợp đồng' },
      { tag: '{gia_tri_da_thanh_toan}', label: 'Số tiền Bên A đã thanh toán', example: '2.484.000 đ' },
      { tag: '{gia_tri_con_lai}', label: 'Số tiền còn phải thanh toán / hoàn trả', example: '0 đ' },
    ],
  },
  {
    groupTitle: 'Hóa đơn GTGT / Hóa đơn nháp',
    items: [
      { tag: '{mau_so_hoa_don}', label: 'Ký hiệu mẫu số hóa đơn', example: '1' },
      { tag: '{ky_hieu_hoa_don}', label: 'Ký hiệu hóa đơn', example: '1C26TVN' },
      { tag: '{so_hoa_don_nhap}', label: 'Số hóa đơn nháp / dự kiến', example: '0000000 (BẢN NHÁP)' },
      { tag: '{ngay_hoa_don}', label: 'Ngày lập hóa đơn (dd/mm/yyyy)', example: '09/12/2026' },
      { tag: '{ngay_hd}', label: 'Ngày hóa đơn (2 chữ số)', example: '09' },
      { tag: '{thang_hd}', label: 'Tháng hóa đơn (2 chữ số)', example: '12' },
      { tag: '{nam_hd}', label: 'Năm hóa đơn (4 chữ số)', example: '2026' },
      { tag: '{hinh_thuc_thanh_toan}', label: 'Hình thức thanh toán', example: 'TM/CK' },
      { tag: '{don_vi_tien_te}', label: 'Đơn vị tiền tệ', example: 'VND' },
      { tag: '{ty_gia}', label: 'Tỷ giá quy đổi', example: '1' },
      { tag: '{ten_don_vi_ban}', label: 'Đơn vị bán hàng (VNPT)', example: 'TTKD VNPT CẦN THƠ' },
      { tag: '{mst_don_vi_ban}', label: 'Mã số thuế đơn vị bán', example: '0106869738-001' },
      { tag: '{dia_chi_don_vi_ban}', label: 'Địa chỉ đơn vị bán hàng', example: 'Số 02 Nguyễn Trãi, Cần Thơ' },
      { tag: '{sdt_don_vi_ban}', label: 'SĐT đơn vị bán hàng', example: '0292 3812345' },
      { tag: '{stk_don_vi_ban}', label: 'STK & Ngân hàng đơn vị bán', example: '1019885655 - SHB' },
      { tag: '{ten_nguoi_mua_hang}', label: 'Họ tên người mua hàng', example: 'Nguyễn Văn A' },
      { tag: '{ten_don_vi_mua}', label: 'Tên đơn vị mua hàng', example: 'CÔNG TY TNHH ABC' },
      { tag: '{mst_nguoi_mua}', label: 'Mã số thuế người mua', example: '1801234567' },
      { tag: '{dia_chi_nguoi_mua}', label: 'Địa chỉ người mua hàng', example: 'Số 02 Nguyễn Trãi, Cần Thơ' },
      { tag: '{stk_nguoi_mua}', label: 'Số tài khoản người mua', example: '1012345678 - Vietcombank' },
      { tag: '{email_nhan_hd}', label: 'Email nhận hóa đơn điện tử', example: 'ketoan@abc.vn' },
      { tag: '{tong_tien_hang}', label: 'Cộng tiền hàng chưa thuế (có đ)', example: '2.000.000 đ' },
      { tag: '{tong_tien_hang_so}', label: 'Cộng tiền hàng chưa thuế (chỉ số)', example: '2.000.000' },
      { tag: '{thue_suat_gtgt}', label: 'Thuế suất GTGT (%)', example: '8%' },
      { tag: '{tien_thue_gtgt}', label: 'Tiền thuế GTGT (có đ)', example: '160.000 đ' },
      { tag: '{tien_thue_gtgt_so}', label: 'Tiền thuế GTGT (chỉ số)', example: '160.000' },
      { tag: '{tong_tien_thanh_toan}', label: 'Tổng cộng tiền thanh toán (có đ)', example: '2.160.000 đ' },
      { tag: '{tong_tien_thanh_toan_so}', label: 'Tổng cộng tiền thanh toán (chỉ số)', example: '2.160.000' },
      { tag: '{ma_tra_cuu}', label: 'Mã tra cứu / Mã thanh toán', example: 'TT18012345' },
      { tag: '{trang_thai_hd_nhap}', label: 'Nhãn hóa đơn nháp', example: 'HÓA ĐƠN NHÁP - CHƯA CÓ GIÁ TRỊ PHÁP LÝ' },
      { tag: '{#ds_hang_hoa}', label: 'Vòng lặp hàng hóa/dịch vụ trên hóa đơn (kết thúc {/ds_hang_hoa})', example: '{stt}, {ten_hh_dv}, {dvt}, {so_luong}, {don_gia}, {thanh_tien}, {thue_suat}, {tien_thue}, {tong_cong}' },
    ],
  },
];

export const ALL_KNOWN_MERGE_TAGS = new Set(
  WORD_MERGE_TAG_GROUPS.flatMap((g) => g.items.map((item) => item.tag.replace(/[{}]/g, '')))
);

export const CA_HANDOVER_VARIABLE_DEFS: Array<{
  key: string;
  label: string;
  placeholder: string;
}> = [
  { key: 'serial_token', label: 'Số Serial Token / Thiết bị', placeholder: 'VNPT2600123456' },
  { key: 'ma_yeu_cau', label: 'Mã yêu cầu / Đơn hàng CA', placeholder: 'YC-CA-2026-0091' },
  { key: 'ten_chung_thu', label: 'Tên Chứng thư số (CN)', placeholder: 'CÔNG TY TNHH ABC' },
  { key: 'loai_thiet_bi', label: 'Loại thiết bị / Ký số', placeholder: 'USB Token PKI / SmartCA' },
  { key: 'so_luong_token', label: 'Số lượng Token bàn giao', placeholder: '1' },
  { key: 'ngay_ban_giao', label: 'Ngày bàn giao', placeholder: '15/12/2026' },
  { key: 'ngay_hieu_luc', label: 'Ngày hiệu lực CTS', placeholder: '15/12/2026' },
  { key: 'hinh_thuc_ban_giao', label: 'Hình thức bàn giao', placeholder: 'Cấp mới / Gia hạn' },
  { key: 'nguoi_nhan', label: 'Người nhận bàn giao', placeholder: 'Nguyễn Văn A' },
  { key: 'cccd_nguoi_nhan', label: 'CCCD người nhận', placeholder: '094090013236' },
  { key: 'sdt_nguoi_nhan', label: 'SĐT người nhận', placeholder: '0918123456' },
  { key: 'email_nguoi_nhan', label: 'Email người nhận', placeholder: 'ketoan@abc.vn' },
  { key: 'noi_ban_giao', label: 'Địa điểm bàn giao', placeholder: 'Tại trụ sở khách hàng' },
  { key: 'nguoi_ban_giao', label: 'Người bàn giao (VNPT)', placeholder: 'Chuyên viên VNPT' },
];

export const LIQUIDATION_VARIABLE_DEFS: Array<{
  key: string;
  label: string;
  placeholder: string;
}> = [
  { key: 'so_hop_dong_goc', label: 'Số hợp đồng gốc thanh lý', placeholder: '01/2025/VNPT-HĐ' },
  { key: 'ngay_ky_hd_goc', label: 'Ngày ký hợp đồng gốc', placeholder: '15/12/2025' },
  { key: 'ngay_thanh_ly', label: 'Ngày thanh lý hợp đồng', placeholder: '15/12/2026' },
  { key: 'ly_do_thanh_ly', label: 'Lý do thanh lý', placeholder: 'Hai bên đã hoàn thành đầy đủ nghĩa vụ hợp đồng' },
  { key: 'gia_tri_da_thanh_toan', label: 'Giá trị đã thanh toán', placeholder: '2.484.000 đ' },
  { key: 'gia_tri_con_lai', label: 'Giá trị còn lại phải quyết toán', placeholder: '0 đ' },
];

export const DRAFT_INVOICE_VARIABLE_DEFS: Array<{
  key: string;
  label: string;
  placeholder: string;
}> = [
  { key: 'mau_so_hoa_don', label: 'Mẫu số hóa đơn', placeholder: '1' },
  { key: 'ky_hieu_hoa_don', label: 'Ký hiệu hóa đơn', placeholder: '1C26TVN' },
  { key: 'so_hoa_don_nhap', label: 'Số hóa đơn nháp', placeholder: '0000000 (NHÁP)' },
  { key: 'hinh_thuc_thanh_toan', label: 'Hình thức thanh toán', placeholder: 'TM/CK' },
  { key: 'don_vi_tien_te', label: 'Đơn vị tiền tệ', placeholder: 'VND' },
  { key: 'ty_gia', label: 'Tỷ giá', placeholder: '1' },
  { key: 'ten_don_vi_ban', label: 'Tên đơn vị bán hàng', placeholder: 'TTKD VNPT' },
  { key: 'mst_don_vi_ban', label: 'MST đơn vị bán hàng', placeholder: '0106869738-001' },
  { key: 'dia_chi_don_vi_ban', label: 'Địa chỉ đơn vị bán hàng', placeholder: 'Số 02 Nguyễn Trãi...' },
  { key: 'sdt_don_vi_ban', label: 'SĐT đơn vị bán hàng', placeholder: '0292...' },
  { key: 'stk_don_vi_ban', label: 'STK đơn vị bán hàng', placeholder: '1019885655 - SHB' },
  { key: 'ten_nguoi_mua_hang', label: 'Họ tên người mua hàng', placeholder: 'Nguyễn Văn A' },
  { key: 'ma_tra_cuu', label: 'Mã tra cứu / Mã TT', placeholder: 'TT18012345' },
  { key: 'trang_thai_hd_nhap', label: 'Nhãn trạng thái nháp', placeholder: 'BẢN NHÁP ĐỐI CHIẾU' },
];

// Tags already covered by the main top form inputs in WordExportModal
export const STANDARD_FORM_COVERED_TAGS = new Set<string>([
  'ten_khach_hang',
  'ten_khach_hang_hoa',
  'khach_hang',
  'mst',
  'ma_so_thue',
  'cccd',
  'mst_cccd',
  'dia_chi',
  'dia_chi_kh',
  'nguoi_dai_dien',
  'dai_dien_a',
  'chuc_vu',
  'chuc_vu_a',
  'cccd_dai_dien',
  'so_cccd_dai_dien',
  'ngay_cap_cccd',
  'ngay_cap',
  'noi_cap_cccd',
  'noi_cap',
  'sdt_kh',
  'dien_thoai_kh',
  'sdt_a',
  'email_kh',
  'email_a',
  'website_kh',
  'stk_kh',
  'ngan_hang_kh',
  'so_dkdn',
  'giay_uy_quyen',
  'ten_dau_moi',
  'chuc_vu_dau_moi',
  'cccd_dau_moi',
  'so_cccd_dau_moi',
  'ngay_cap_cccd_dau_moi',
  'sdt_dau_moi',
  'email_dau_moi',
  'so_hop_dong',
  'so_van_ban',
  'ngay_lap',
  'ngay',
  'thang',
  'nam',
  'dia_danh',
  'ngay_thang_nam',
  'dich_vu',
  'goi_cuoc',
  'ma_thue_bao',
  'ma_thanh_toan',
  'chu_ky',
  'so_thang',
  'so_luong_dv',
  'so_luong',
  'don_gia_dv',
  'don_gia_dv_so',
  'don_gia',
  'ngay_het_han',
  'han_su_dung',
  'ghi_chu',
  'ghi_chu_ban_giao',
  'ghi_chu_hd',
  'tien_truoc_thue',
  'tien_truoc_thue_so',
  'phi_dv',
  'phi_dich_vu',
  'phi_thiet_bi',
  'phi_thiet_bi_so',
  'don_gia_tb_so',
  'so_luong_thiet_bi',
  'tien_vat_dv',
  'tien_vat_dv_so',
  'tong_dv_sau_thue',
  'tong_dv_sau_thue_so',
  'tien_vat_tb',
  'tien_vat_tb_so',
  'tong_tb_sau_thue',
  'tong_tb_sau_thue_so',
  'tong_truoc_thue',
  'tong_truoc_thue_so',
  'tien_vat',
  'tien_vat_so',
  'vat',
  'thue_vat',
  'tong_sau_thue',
  'tong_sau_thue_so',
  'tong_tien',
  'thanh_tien',
  'tien_bang_chu',
  'bang_chu',
  'so_hoa_don',
  'ngay_hoa_don',
  'ngay_thanh_toan',
  'noi_dung_ck',
  'stk_vnpt',
  'ngan_hang_vnpt',
  'chu_tk_vnpt',
  'ds_hang_muc',
  'hang_muc',
  'don_vi',
  'noi_lam_viec',
  'nguoi_lap',
  'ten_nv',
  'ma_nv',
  'chuc_danh_nv',
  'sdt_nv',
  'nguoi_ky_b',
  'dai_dien_b',
  'chuc_vu_ky_b',
  'chuc_vu_b',
  'cts_ho_ten',
  'cts_dia_chi',
  'cts_chuc_vu',
  'cts_cccd',
  'cts_quoc_tich',
  'cts_ngay_cap',
  'cts_noi_cap',
  'cts_sdt',
  'cts_email',
  'ds_ca_nhan_cts',
  'tick_to_chuc',
  'tick_ca_nhan_tc',
  'tick_ca_nhan',
  'tick_cap_moi',
  'tick_gia_han',
  'tick_1_nam',
  'tick_2_nam',
  'tick_3_nam',
  'tick_thang_khac',
  'so_thang_khac',
  'tick_vnpt_ca',
  'tick_smartca',
  'tick_vnpt_tao_khoa',
  'tick_kh_tu_tao',
  'tick_smartca_cb',
  'tick_smartca_nc',
  'tick_smartca_tc_cb',
  'tick_smartca_tc_nc',
  'tick_smartca_cn_cb',
  'tick_smartca_cn_nc',
  'tick_smartca_1lan',
  'mau_so_hoa_don',
  'ky_hieu_hoa_don',
  'so_hoa_don_nhap',
  'ngay_hd',
  'thang_hd',
  'nam_hd',
  'hinh_thuc_thanh_toan',
  'don_vi_tien_te',
  'ty_gia',
  'ten_nguoi_mua_hang',
  'ten_don_vi_mua',
  'mst_nguoi_mua',
  'dia_chi_nguoi_mua',
  'stk_nguoi_mua',
  'email_nhan_hd',
  'tong_tien_hang',
  'tong_tien_hang_so',
  'thue_suat_gtgt',
  'tien_thue_gtgt',
  'tien_thue_gtgt_so',
  'tong_tien_thanh_toan',
  'tong_tien_thanh_toan_so',
  'ma_tra_cuu',
  'ds_hang_hoa',
]);

import {
  deleteUserSubDoc,
  getUserCloudMetaArray,
  getUserSubDoc,
  listUserSubDocs,
  safeStorage,
  saveUserSubDoc,
  syncUserCloudMetaArray,
} from '../services/storage';
import type { PdfOverlayField } from './pdfOverlayTemplate';

export type { PdfOverlayField };

export interface CustomWordTemplateMeta {
  id: string;
  ownerUsername: string;
  name: string;
  serviceName: string; // 'ALL' = Tất cả dịch vụ / Mặc định, hoặc tên dịch vụ cụ thể (vd: 'VNPT-CA')
  docKind: CustomWordDocKind;
  templateFormat?: 'DOCX' | 'PDF_OVERLAY';
  pdfOverlayFields?: PdfOverlayField[];
  fileName: string;
  originalFileName?: string;
  originalMimeType?: string;
  defaultFontFamily?: string;
  sizeBytes: number;
  detectedTags: string[];
  delimiterMode: 'single' | 'double' | 'none';
  isDefault?: boolean;
  hasOriginalBackup?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredWordTemplateRecord extends CustomWordTemplateMeta {
  binary: ArrayBuffer;
  originalBinary?: ArrayBuffer;
}

interface CloudWordTemplateDoc extends CustomWordTemplateMeta {
  binaryBase64?: string;
  originalBinaryBase64?: string;
}

const IDB_NAME = 'vnpt_word_templates_idb';
const IDB_VERSION = 1;
const STORE_NAME = 'templates';
const META_STORAGE_PREFIX = 'vnpt_wtpl_meta_v1_';
const BIN_STORAGE_PREFIX = 'vnpt_wtpl_bin_v1_';
const ORIG_BIN_STORAGE_PREFIX = 'vnpt_wtpl_orig_v1_';
export const MAX_WORD_TEMPLATE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_INLINE_CLOUD_BIN_BYTES = 650 * 1024; // ~888 KB base64

function normalizeOwner(username?: string): string {
  return String(username || 'default').trim().toLowerCase() || 'default';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function openTemplateDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB để lưu mẫu Word.'));
      return;
    }
    const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('ownerUsername', 'ownerUsername', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Không thể mở kho lưu trữ mẫu Word.'));
  });
}

function stripBinary(record: StoredWordTemplateRecord | CloudWordTemplateDoc | CustomWordTemplateMeta): CustomWordTemplateMeta {
  const rec = record as Partial<StoredWordTemplateRecord & CloudWordTemplateDoc>;
  return {
    id: String(rec.id || ''),
    ownerUsername: normalizeOwner(rec.ownerUsername),
    name: String(rec.name || ''),
    serviceName: String(rec.serviceName || 'ALL'),
    docKind: (rec.docKind || 'CONTRACT') as CustomWordDocKind,
    ...(rec.templateFormat ? { templateFormat: rec.templateFormat } : {}),
    ...(Array.isArray(rec.pdfOverlayFields)
      ? { pdfOverlayFields: rec.pdfOverlayFields }
      : {}),
    fileName: String(rec.fileName || ''),
    ...(rec.originalFileName ? { originalFileName: String(rec.originalFileName) } : {}),
    ...(rec.originalMimeType ? { originalMimeType: String(rec.originalMimeType) } : {}),
    ...(rec.defaultFontFamily ? { defaultFontFamily: String(rec.defaultFontFamily) } : {}),
    sizeBytes: Number(rec.sizeBytes) || 0,
    detectedTags: Array.isArray(rec.detectedTags) ? rec.detectedTags : [],
    delimiterMode: (rec.delimiterMode || 'none') as 'single' | 'double' | 'none',
    isDefault: Boolean(rec.isDefault),
    hasOriginalBackup: Boolean(
      rec.hasOriginalBackup || rec.originalBinary || rec.originalBinaryBase64
    ),
    createdAt: String(rec.createdAt || new Date().toISOString()),
    updatedAt: String(rec.updatedAt || rec.createdAt || new Date().toISOString()),
  };
}

function sortTemplateMetas(metas: CustomWordTemplateMeta[]): CustomWordTemplateMeta[] {
  return [...metas].sort((a, b) => {
    if (a.isDefault && !b.isDefault) return -1;
    if (!a.isDefault && b.isDefault) return 1;
    if (a.serviceName === 'ALL' && b.serviceName !== 'ALL') return 1;
    if (a.serviceName !== 'ALL' && b.serviceName === 'ALL') return -1;
    return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
  });
}

function readLocalMetaList(owner: string): CustomWordTemplateMeta[] {
  try {
    const raw = safeStorage.getItem(`${META_STORAGE_PREFIX}${owner}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((m) => stripBinary(m)) : [];
  } catch {
    return [];
  }
}

function writeLocalMetaList(owner: string, list: CustomWordTemplateMeta[]): void {
  try {
    safeStorage.setItem(`${META_STORAGE_PREFIX}${owner}`, JSON.stringify(sortTemplateMetas(list)));
  } catch {
    // ignore quota issues
  }
}

function writeLocalBinary(id: string, binary: ArrayBuffer, prefix = BIN_STORAGE_PREFIX): void {
  if (binary.byteLength > MAX_INLINE_CLOUD_BIN_BYTES) return;
  try {
    safeStorage.setItem(`${prefix}${id}`, arrayBufferToBase64(binary));
  } catch {
    // ignore quota errors
  }
}

function readLocalBinary(id: string, prefix = BIN_STORAGE_PREFIX): ArrayBuffer | null {
  try {
    const b64 = safeStorage.getItem(`${prefix}${id}`);
    if (!b64) return null;
    return base64ToArrayBuffer(b64);
  } catch {
    return null;
  }
}

async function idbGetAllByOwner(owner: string): Promise<StoredWordTemplateRecord[]> {
  try {
    const db = await openTemplateDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('ownerUsername');
      const req = index.getAll(owner);
      req.onsuccess = () => resolve((req.result || []) as StoredWordTemplateRecord[]);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbGetById(id: string): Promise<StoredWordTemplateRecord | null> {
  try {
    const db = await openTemplateDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredWordTemplateRecord | undefined) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPutRecord(record: StoredWordTemplateRecord): Promise<void> {
  try {
    const db = await openTemplateDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

async function idbDeleteById(id: string): Promise<void> {
  try {
    const db = await openTemplateDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function listWordTemplates(
  ownerUsername?: string
): Promise<CustomWordTemplateMeta[]> {
  const owner = normalizeOwner(ownerUsername);
  const merged = new Map<string, CustomWordTemplateMeta>();

  const upsertIntoMap = (meta: CustomWordTemplateMeta) => {
    const prev = merged.get(meta.id);
    if (!prev || (meta.updatedAt || meta.createdAt) >= (prev.updatedAt || prev.createdAt)) {
      merged.set(meta.id, meta);
    }
  };

  readLocalMetaList(owner).forEach(upsertIntoMap);

  const idbRows = await idbGetAllByOwner(owner);
  idbRows.forEach((row) => upsertIntoMap(stripBinary(row)));

  if (owner && owner !== 'default') {
    const [cloudDocs, cloudMetaArray] = await Promise.all([
      listUserSubDocs<CloudWordTemplateDoc>(owner, 'wordTemplates'),
      getUserCloudMetaArray<CustomWordTemplateMeta>(owner, 'wordTemplatesMeta'),
    ]);

    if (Array.isArray(cloudMetaArray)) {
      cloudMetaArray.forEach((m) => upsertIntoMap(stripBinary(m)));
    }

    if (Array.isArray(cloudDocs)) {
      for (const cd of cloudDocs) {
        const cleanMeta = stripBinary(cd);
        upsertIntoMap(cleanMeta);
        if (cd.binaryBase64) {
          const existingIdb = idbRows.find((r) => r.id === cd.id);
          if (!existingIdb) {
            try {
              const binary = base64ToArrayBuffer(cd.binaryBase64);
              const originalBinary = cd.originalBinaryBase64
                ? base64ToArrayBuffer(cd.originalBinaryBase64)
                : undefined;
              writeLocalBinary(cd.id, binary);
              if (originalBinary) {
                writeLocalBinary(cd.id, originalBinary, ORIG_BIN_STORAGE_PREFIX);
              }
              await idbPutRecord({
                ...cleanMeta,
                binary,
                ...(originalBinary ? { originalBinary } : {}),
              });
            } catch {
              // ignore
            }
          }
        }
      }
    }
  }

  const sorted = sortTemplateMetas(Array.from(merged.values()));
  writeLocalMetaList(owner, sorted);
  return sorted;
}

export async function saveWordTemplate(input: {
  id?: string;
  ownerUsername?: string;
  name: string;
  serviceName: string;
  docKind: CustomWordDocKind;
  templateFormat?: 'DOCX' | 'PDF_OVERLAY';
  pdfOverlayFields?: PdfOverlayField[];
  fileName: string;
  originalFileName?: string;
  originalMimeType?: string;
  defaultFontFamily?: string;
  sizeBytes: number;
  detectedTags: string[];
  delimiterMode: 'single' | 'double' | 'none';
  isDefault?: boolean;
  binary: ArrayBuffer;
  originalBinary?: ArrayBuffer;
}): Promise<CustomWordTemplateMeta> {
  if (input.sizeBytes > MAX_WORD_TEMPLATE_BYTES) {
    throw new Error('File mẫu vượt quá giới hạn 15 MB.');
  }
  const owner = normalizeOwner(input.ownerUsername);
  const now = new Date().toISOString();
  const cleanService = input.serviceName.trim() || 'ALL';
  const existingMetas = await listWordTemplates(owner);
  const existingPrevMeta = input.id ? existingMetas.find((m) => m.id === input.id) : undefined;
  const existingPrevIdb = input.id ? await idbGetById(input.id) : null;
  const sameScopeHasDefault = existingMetas.some(
    (m) =>
      m.docKind === input.docKind &&
      m.serviceName.trim().toLowerCase() === cleanService.toLowerCase() &&
      m.isDefault
  );
  const shouldBeDefault = input.isDefault ?? !sameScopeHasDefault;

  // Never alter or overwrite the original uploaded binary once stored
  const preservedOriginalBinary =
    existingPrevIdb?.originalBinary ||
    (input.id ? readLocalBinary(input.id, ORIG_BIN_STORAGE_PREFIX) : null) ||
    input.originalBinary ||
    existingPrevIdb?.binary ||
    input.binary.slice(0);

  const resolvedOriginalMimeType =
    existingPrevMeta?.originalMimeType ||
    input.originalMimeType ||
    undefined;
  const resolvedDefaultFontFamily =
    input.defaultFontFamily ||
    existingPrevMeta?.defaultFontFamily ||
    undefined;
  const resolvedTemplateFormat =
    input.templateFormat ||
    existingPrevMeta?.templateFormat ||
    undefined;
  const resolvedOverlayFields =
    input.pdfOverlayFields !== undefined
      ? input.pdfOverlayFields
      : existingPrevMeta?.pdfOverlayFields;

  const meta: CustomWordTemplateMeta = {
    id:
      input.id ||
      `wtpl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ownerUsername: owner,
    name: input.name.trim() || input.fileName.replace(/\.(docx|pdf)$/i, ''),
    serviceName: cleanService,
    docKind: input.docKind,
    ...(resolvedTemplateFormat ? { templateFormat: resolvedTemplateFormat } : {}),
    ...(Array.isArray(resolvedOverlayFields)
      ? { pdfOverlayFields: resolvedOverlayFields }
      : {}),
    fileName: input.fileName,
    ...(input.originalFileName || existingPrevMeta?.originalFileName
      ? { originalFileName: input.originalFileName || existingPrevMeta?.originalFileName }
      : {}),
    ...(resolvedOriginalMimeType ? { originalMimeType: resolvedOriginalMimeType } : {}),
    ...(resolvedDefaultFontFamily ? { defaultFontFamily: resolvedDefaultFontFamily } : {}),
    sizeBytes: input.sizeBytes,
    detectedTags: Array.from(new Set(input.detectedTags)),
    delimiterMode: input.delimiterMode,
    isDefault: shouldBeDefault,
    hasOriginalBackup: Boolean(preservedOriginalBinary),
    createdAt: existingPrevMeta?.createdAt || now,
    updatedAt: now,
  };

  // Clear previous default in same service + docKind if this one is default
  const updatedMetas: CustomWordTemplateMeta[] = existingMetas
    .filter((m) => m.id !== meta.id)
    .map((m) => {
      if (
        shouldBeDefault &&
        m.isDefault &&
        m.docKind === meta.docKind &&
        m.serviceName.trim().toLowerCase() === cleanService.toLowerCase()
      ) {
        return { ...m, isDefault: false, updatedAt: now };
      }
      return m;
    });

  // Update IDB for cleared defaults
  for (const m of updatedMetas) {
    const prev = existingMetas.find((p) => p.id === m.id);
    if (prev && prev.isDefault !== m.isDefault) {
      const full = await idbGetById(m.id);
      if (full) {
        await idbPutRecord({ ...full, isDefault: m.isDefault, updatedAt: m.updatedAt });
      }
      if (owner && owner !== 'default') {
        await saveUserSubDoc(owner, 'wordTemplates', m.id, m as unknown as Record<string, unknown>);
      }
    }
  }

  await idbPutRecord({
    ...meta,
    binary: input.binary,
    originalBinary: preservedOriginalBinary,
  });
  writeLocalBinary(meta.id, input.binary);
  if (preservedOriginalBinary) {
    writeLocalBinary(meta.id, preservedOriginalBinary, ORIG_BIN_STORAGE_PREFIX);
  }

  const finalList = sortTemplateMetas([meta, ...updatedMetas]);
  writeLocalMetaList(owner, finalList);

  if (owner && owner !== 'default') {
    const canInlineOrig =
      preservedOriginalBinary &&
      input.binary.byteLength + preservedOriginalBinary.byteLength <= MAX_INLINE_CLOUD_BIN_BYTES;
    const cloudPayload: Record<string, unknown> = {
      ...meta,
      ...(input.binary.byteLength <= MAX_INLINE_CLOUD_BIN_BYTES
        ? { binaryBase64: arrayBufferToBase64(input.binary) }
        : {}),
      ...(canInlineOrig && preservedOriginalBinary
        ? { originalBinaryBase64: arrayBufferToBase64(preservedOriginalBinary) }
        : {}),
    };
    await Promise.all([
      saveUserSubDoc(owner, 'wordTemplates', meta.id, cloudPayload),
      syncUserCloudMetaArray(owner, 'wordTemplatesMeta', finalList),
    ]);
  }

  return meta;
}

export async function setWordTemplateAsDefault(
  id: string,
  ownerUsername?: string
): Promise<CustomWordTemplateMeta | null> {
  const owner = normalizeOwner(ownerUsername);
  const allMetas = await listWordTemplates(owner);
  const target = allMetas.find((m) => m.id === id);
  if (!target) return null;

  const now = new Date().toISOString();
  const normService = target.serviceName.trim().toLowerCase();
  let updatedTarget: CustomWordTemplateMeta = { ...target, isDefault: true, updatedAt: now };

  const nextMetas = allMetas.map((m) => {
    if (m.id === id) {
      updatedTarget = { ...m, isDefault: true, updatedAt: now };
      return updatedTarget;
    }
    if (
      m.docKind === target.docKind &&
      m.serviceName.trim().toLowerCase() === normService &&
      m.isDefault
    ) {
      return { ...m, isDefault: false, updatedAt: now };
    }
    return m;
  });

  for (const m of nextMetas) {
    const prev = allMetas.find((p) => p.id === m.id);
    if (!prev || prev.isDefault !== m.isDefault) {
      const full = await idbGetById(m.id);
      if (full) {
        await idbPutRecord({ ...full, isDefault: m.isDefault, updatedAt: m.updatedAt });
      }
      if (owner && owner !== 'default') {
        await saveUserSubDoc(owner, 'wordTemplates', m.id, m as unknown as Record<string, unknown>);
      }
    }
  }

  const sorted = sortTemplateMetas(nextMetas);
  writeLocalMetaList(owner, sorted);
  if (owner && owner !== 'default') {
    await syncUserCloudMetaArray(owner, 'wordTemplatesMeta', sorted);
  }
  return updatedTarget;
}

export async function getWordTemplateBinary(
  id: string,
  ownerUsername?: string
): Promise<{ meta: CustomWordTemplateMeta; binary: ArrayBuffer } | null> {
  const idbRec = await idbGetById(id);
  if (idbRec && idbRec.binary) {
    return {
      meta: stripBinary(idbRec),
      binary: idbRec.binary,
    };
  }

  const normalizedOwnerHint = ownerUsername ? normalizeOwner(ownerUsername) : '';
  const localMeta = normalizedOwnerHint
    ? readLocalMetaList(normalizedOwnerHint).find((m) => m.id === id) || null
    : null;
  const resolvedOwner = normalizedOwnerHint || localMeta?.ownerUsername || '';

  const localBin = readLocalBinary(id);
  if (localBin && localMeta) {
    await idbPutRecord({ ...localMeta, binary: localBin });
    return { meta: localMeta, binary: localBin };
  }

  if (resolvedOwner && resolvedOwner !== 'default') {
    const cloudDoc = await getUserSubDoc<CloudWordTemplateDoc>(
      resolvedOwner,
      'wordTemplates',
      id
    );
    if (cloudDoc && cloudDoc.binaryBase64) {
      const binary = base64ToArrayBuffer(cloudDoc.binaryBase64);
      const cleanMeta = stripBinary(cloudDoc);
      await idbPutRecord({ ...cleanMeta, binary });
      writeLocalBinary(id, binary);
      return { meta: cleanMeta, binary };
    }
  }

  return null;
}

function resolveOriginalMimeType(meta: CustomWordTemplateMeta, fileName: string): string {
  if (meta.originalMimeType) return meta.originalMimeType;
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.doc')) return 'application/msword';
  return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
}

export async function getWordTemplateOriginalBinary(
  id: string,
  ownerUsername?: string
): Promise<{
  meta: CustomWordTemplateMeta;
  binary: ArrayBuffer;
  fileName: string;
  mimeType: string;
} | null> {
  const idbRec = await idbGetById(id);
  if (idbRec && (idbRec.originalBinary || idbRec.binary)) {
    const meta = stripBinary(idbRec);
    const fileName = meta.originalFileName || meta.fileName;
    return {
      meta,
      binary: idbRec.originalBinary || idbRec.binary,
      fileName,
      mimeType: resolveOriginalMimeType(meta, fileName),
    };
  }

  const normalizedOwnerHint = ownerUsername ? normalizeOwner(ownerUsername) : '';
  const localMeta = normalizedOwnerHint
    ? readLocalMetaList(normalizedOwnerHint).find((m) => m.id === id) || null
    : null;
  const resolvedOwner = normalizedOwnerHint || localMeta?.ownerUsername || '';

  const localOrig = readLocalBinary(id, ORIG_BIN_STORAGE_PREFIX);
  if (localOrig && localMeta) {
    const fileName = localMeta.originalFileName || localMeta.fileName;
    return {
      meta: localMeta,
      binary: localOrig,
      fileName,
      mimeType: resolveOriginalMimeType(localMeta, fileName),
    };
  }

  if (resolvedOwner && resolvedOwner !== 'default') {
    const cloudDoc = await getUserSubDoc<CloudWordTemplateDoc>(
      resolvedOwner,
      'wordTemplates',
      id
    );
    const b64 = cloudDoc?.originalBinaryBase64 || cloudDoc?.binaryBase64;
    if (cloudDoc && b64) {
      const binary = base64ToArrayBuffer(b64);
      const cleanMeta = stripBinary(cloudDoc);
      const fileName = cleanMeta.originalFileName || cleanMeta.fileName;
      return {
        meta: cleanMeta,
        binary,
        fileName,
        mimeType: resolveOriginalMimeType(cleanMeta, fileName),
      };
    }
  }

  const fallback = await getWordTemplateBinary(id, ownerUsername);
  if (!fallback) return null;
  const fileName = fallback.meta.originalFileName || fallback.meta.fileName;
  return {
    meta: fallback.meta,
    binary: fallback.binary,
    fileName,
    mimeType: resolveOriginalMimeType(fallback.meta, fileName),
  };
}

export async function deleteWordTemplate(
  id: string,
  ownerUsername?: string
): Promise<void> {
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);

  await idbDeleteById(id);
  try {
    safeStorage.removeItem(`${BIN_STORAGE_PREFIX}${id}`);
    safeStorage.removeItem(`${ORIG_BIN_STORAGE_PREFIX}${id}`);
  } catch {
    // ignore
  }

  const nextList = readLocalMetaList(owner).filter((m) => m.id !== id);
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      deleteUserSubDoc(owner, 'wordTemplates', id),
      syncUserCloudMetaArray(owner, 'wordTemplatesMeta', nextList),
    ]);
  }
}

export function findMatchingCustomTemplate(
  templates: CustomWordTemplateMeta[],
  recordServices: string[],
  docKind: CustomWordDocKind,
  preferredTemplateId?: string
): CustomWordTemplateMeta | null {
  const candidates = templates.filter((t) => t.docKind === docKind);
  if (candidates.length === 0) return null;

  if (preferredTemplateId) {
    const preferred = candidates.find((t) => t.id === preferredTemplateId);
    if (preferred) return preferred;
  }

  const normalizedServices = recordServices.map((s) => s.trim().toLowerCase());
  const exactMatches = candidates.filter(
    (t) =>
      t.serviceName !== 'ALL' &&
      normalizedServices.includes(t.serviceName.trim().toLowerCase())
  );
  if (exactMatches.length > 0) {
    return exactMatches.find((t) => t.isDefault) || exactMatches[0];
  }

  const allMatches = candidates.filter((t) => t.serviceName === 'ALL');
  if (allMatches.length > 0) {
    return allMatches.find((t) => t.isDefault) || allMatches[0];
  }

  return null;
}
