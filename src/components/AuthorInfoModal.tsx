import React from 'react';
import { Award, Building2, Phone, ShieldCheck, User, X } from 'lucide-react';
import { ADMIN_SUPPORT_PHONE } from '../constants';
import { VnptLogo } from './VnptLogo';

interface AuthorInfoModalProps {
  open: boolean;
  onClose: () => void;
}

export const AuthorInfoModal: React.FC<AuthorInfoModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[120] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="author-info-title"
        className="animate-modal-dialog bg-white rounded-xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#004280] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="vnpt-logo-light-box w-10 h-10 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0">
              <VnptLogo />
            </div>
            <div className="min-w-0">
              <h3 id="author-info-title" className="text-sm font-bold text-white truncate">
                Giới Thiệu &amp; Bản Quyền Hệ Thống
              </h3>
              <p className="text-[11px] text-sky-200 truncate">
                Quản Lý Công Việc VNPT · Phiên bản 2026
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-sky-100 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <User className="w-4 h-4 text-[#005aab] shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] text-slate-500">Tác giả thiết kế &amp; phát triển</div>
                <div className="text-sm font-bold text-slate-900">
                  Đoàn Trung Kiên (Kiendt.stg)
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Building2 className="w-4 h-4 text-[#005aab] shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] text-slate-500">Đơn vị công tác</div>
                <div className="font-semibold text-slate-800">
                  VNPT Ngã Năm — Viễn Thông Cần Thơ
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Phone className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] text-slate-500">Điện thoại liên hệ &amp; hỗ trợ</div>
                <div className="font-mono font-bold text-slate-900">{ADMIN_SUPPORT_PHONE}</div>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-slate-700 leading-relaxed flex items-start gap-2.5">
            <Award className="w-4 h-4 text-[#005aab] shrink-0 mt-0.5" />
            <div className="text-[11.5px] space-y-1.5">
              <div className="font-bold text-slate-900">
                Các tính năng mới đã cập nhật:
              </div>
              <ul className="space-y-1 text-slate-700 list-disc pl-4">
                <li>
                  <strong className="text-slate-900">Trợ lý AI Đa phương tiện:</strong> Bóc tách tin Zalo, chụp CCCD 2 mặt / GPKD nhiều tờ, đọc hóa đơn XML/PDF, tạo Poster quảng bá VNPT, Trợ lý giọng nói (ghi âm tạo đơn &amp; nghe bản tin KPI), Bot Telegram, đối soát chuyển khoản &amp; MST Thuế.
                </li>
                <li>
                  <strong className="text-slate-900">Hợp đồng Word, Báo giá &amp; Google Drive:</strong> Kho mẫu Word có AI gắn biến thông minh, trộn dữ liệu xuất hợp đồng tự động, lập bảng Báo giá nhanh và đồng bộ lưu trữ thẳng vào thư mục VNPT trên Google Drive.
                </li>
                <li>
                  <strong className="text-slate-900">Điều hành Công nợ, VietQR &amp; Phiếu lương:</strong> Lọc nhanh theo nhóm dịch vụ VNPT, tạo mã VietQR thu tiền, Trung tâm nhắc gia hạn thuê bao, in Phiếu lương A4 và nhập/xuất bảng kê Excel.
                </li>
                <li>
                  <strong className="text-slate-900">Giao diện &amp; Tiện ích mới:</strong> Thanh điều hướng trái mở rộng/thu gọn, Tìm nhanh <kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono">Ctrl+K</kbd>, giao diện Sáng/Tối đồng bộ hình ảnh, tối ưu trên điện thoại và bảo mật tách biệt theo từng nhân viên trên Firebase.
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>© 2026 Đoàn Trung Kiên (Kiendt.stg)</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md btn-primary-vnpt text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
