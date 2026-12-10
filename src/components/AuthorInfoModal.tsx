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
            <div className="w-10 h-10 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0">
              <VnptLogo />
            </div>
            <div className="min-w-0">
              <h3 id="author-info-title" className="text-sm font-bold text-white truncate">
                Thông Tin Tác Giả &amp; Bản Quyền
              </h3>
              <p className="text-[11px] text-sky-200 truncate">
                Quản Lý Công Việc VNPT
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

          <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 text-slate-700 leading-relaxed flex items-start gap-2.5">
            <Award className="w-4 h-4 text-[#005aab] shrink-0 mt-0.5" />
            <div className="text-[11.5px] space-y-1">
              <div className="font-semibold text-slate-900">
                Tính năng nổi bật đã nâng cấp:
              </div>
              <p>
                Quét Camera AI nhiều ảnh (CCCD 2 mặt, GPKD nhiều tờ) &amp; hóa đơn XML/PDF; Kho mẫu Word theo từng dịch vụ, xuất hợp đồng tự điền biến/tích ô &amp; lưu trữ hợp đồng đã tạo; Danh mục Khách hàng xuất mẫu đi ký trước; VietQR SHB, đối soát phiếu lương A4 và đồng bộ tự động Firebase.
              </p>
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
