import React, { useEffect, useRef, useState } from 'react';
import { IdCard, Info, PenTool, Save, Stamp, Trash2, Upload, User, X } from 'lucide-react';
import { DEFAULT_UNIT_HEADER } from '../constants';
import { UserProfile } from '../types';
import { isValidPhoneVN, normalizePhoneVN, normalizeUnitHeader } from '../utils/formatters';
import { SignaturePadModal } from './SignaturePadModal';

interface ProfileInfoModalProps {
  open: boolean;
  focusSection: 'personal' | 'approver';
  targetUsername: string;
  targetProfile: UserProfile;
  isViewingMember: boolean;
  onClose: () => void;
  onSave: (updated: UserProfile) => Promise<void>;
}

export const ProfileInfoModal: React.FC<ProfileInfoModalProps> = ({
  open,
  focusSection,
  targetUsername,
  targetProfile,
  isViewingMember,
  onClose,
  onSave,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [workplace, setWorkplace] = useState('');
  const [unitHeader, setUnitHeader] = useState(DEFAULT_UNIT_HEADER);
  const [approverTitle, setApproverTitle] = useState('Xác nhận của Quản lý / Kế toán');
  const [approverJobTitle, setApproverJobTitle] = useState('');
  const [approverName, setApproverName] = useState('');
  const [preparerSignatureDataUrl, setPreparerSignatureDataUrl] = useState('');
  const [preparerSignatureSigned, setPreparerSignatureSigned] = useState(false);
  const [sigPadOpen, setSigPadOpen] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [saving, setSaving] = useState(false);

  const personalInputRef = useRef<HTMLInputElement>(null);
  const approverInputRef = useRef<HTMLInputElement>(null);
  const initializedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initializedForUserRef.current = null;
      return;
    }
    if (initializedForUserRef.current === targetUsername) return;
    initializedForUserRef.current = targetUsername;

    setDisplayName(targetProfile.displayName || targetUsername);
    setEmployeeCode(targetProfile.employeeCode || '');
    setPhoneNumber(targetProfile.phoneNumber || '');
    setJobTitle(targetProfile.jobTitle || '');
    setWorkplace(targetProfile.workplace || '');
    setUnitHeader(normalizeUnitHeader(targetProfile.unitHeader));
    setApproverTitle(targetProfile.approverTitle || 'Xác nhận của Quản lý / Kế toán');
    setApproverJobTitle(targetProfile.approverJobTitle || '');
    setApproverName(targetProfile.approverName || '');
    setPreparerSignatureDataUrl(targetProfile.preparerSignatureDataUrl || '');
    setPreparerSignatureSigned(Boolean(targetProfile.preparerSignatureSigned));
    setSigPadOpen(false);
    setPhoneError('');

    setTimeout(() => {
      if (focusSection === 'approver') {
        approverInputRef.current?.focus();
      } else {
        personalInputRef.current?.focus();
      }
    }, 30);
  }, [open, focusSection, targetUsername, targetProfile]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    const normalizedPhone = normalizePhoneVN(phoneNumber);
    if (normalizedPhone && !isValidPhoneVN(normalizedPhone)) {
      setPhoneError('Số điện thoại không hợp lệ (cần 10–11 số, bắt đầu bằng 0 hoặc +84).');
      return;
    }
    setPhoneError('');
    setSaving(true);
    try {
      await onSave({
        displayName: displayName.trim(),
        employeeCode: employeeCode.trim(),
        phoneNumber: normalizedPhone,
        jobTitle: jobTitle.trim(),
        workplace: workplace.trim(),
        unitHeader: unitHeader.trim() || DEFAULT_UNIT_HEADER,
        approverTitle: approverTitle.trim() || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: approverJobTitle.trim(),
        approverName: approverName.trim(),
        preparerSignatureDataUrl: preparerSignatureDataUrl.trim(),
        preparerSignatureSigned: preparerSignatureDataUrl.trim() ? preparerSignatureSigned : false,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[96] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <IdCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Thông Tin Cá Nhân, Đơn Vị & Người Ký Duyệt
              </h3>
              <p className="text-xs text-slate-500">
                {isViewingMember
                  ? `Đang chỉnh sửa thông tin phiếu lương cho thành viên @${targetUsername}`
                  : 'Dữ liệu sẽ được tự động nạp vào Phiếu lương & Đối soát'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" />
              <span>1. Thông tin cá nhân & Đơn vị (Người lập phiếu)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Họ và tên hiển thị <span className="text-red-500">*</span>
                </label>
                <input
                  ref={personalInputRef}
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mã nhân viên</label>
                <input
                  type="text"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  placeholder="VD: NV12345 hoặc VNP01234"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Chức danh</label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="VD: Chuyên viên Kinh doanh..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nơi làm việc</label>
                <input
                  type="text"
                  value={workplace}
                  onChange={(e) => setWorkplace(e.target.value)}
                  placeholder="VD: Phòng Bán hàng Doanh nghiệp..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Số điện thoại nhân viên <span className="text-[10px] font-normal text-slate-500">(dùng nhận MK khi quên mật khẩu)</span>
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value);
                    if (phoneError) setPhoneError('');
                  }}
                  placeholder="VD: 0912345678"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
                {phoneError && (
                  <p className="text-[11px] font-semibold text-red-600 mt-1">{phoneError}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tiêu đề đơn vị trên Phiếu lương
                </label>
                <input
                  type="text"
                  value={unitHeader}
                  onChange={(e) => setUnitHeader(e.target.value)}
                  placeholder="VIỄN THÔNG CẦN THƠ - VNPT NGÃ NĂM"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-blue-800 bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Chữ ký Người lập phiếu (Phiếu lương)
                </label>
                <div className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {preparerSignatureDataUrl ? (
                    <div className="flex items-center gap-3">
                      <div className="w-28 h-14 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center p-1 overflow-hidden shrink-0">
                        <img
                          src={preparerSignatureDataUrl}
                          alt="Chữ ký người lập phiếu"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={preparerSignatureSigned}
                          onChange={(e) => setPreparerSignatureSigned(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Ký sẵn vào mục Người lập phiếu</span>
                      </label>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Chưa tải chữ ký cá nhân. Tải ảnh chữ ký hoặc ký tay trực tiếp.
                    </span>
                  )}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSigPadOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {preparerSignatureDataUrl ? (
                        <PenTool className="w-3.5 h-3.5" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{preparerSignatureDataUrl ? 'Đổi chữ ký' : 'Add chữ ký'}</span>
                    </button>
                    {preparerSignatureDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreparerSignatureDataUrl('');
                          setPreparerSignatureSigned(false);
                        }}
                        className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 cursor-pointer"
                        title="Xóa chữ ký"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
              <Stamp className="w-3.5 h-3.5" />
              <span>2. Thông tin người ký duyệt (Quản lý / Kế toán)</span>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tiêu đề mục ký duyệt
              </label>
              <input
                type="text"
                value={approverTitle}
                onChange={(e) => setApproverTitle(e.target.value)}
                placeholder="Mặc định: Xác nhận của Quản lý / Kế toán"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Chức danh người ký duyệt
                </label>
                <input
                  type="text"
                  value={approverJobTitle}
                  onChange={(e) => setApproverJobTitle(e.target.value)}
                  placeholder="VD: Trưởng phòng Bán hàng / Kế toán trưởng"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Họ và tên người ký duyệt
                </label>
                <input
                  ref={approverInputRef}
                  type="text"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="VD: Nguyễn Văn B"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                />
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 text-[11px] text-slate-600 flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              Tất cả thông tin cá nhân, đơn vị và người ký duyệt sẽ tự động lưu cho các kỳ lương sau, hiển thị trực tiếp trên <strong>Phiếu lương / Đối soát A4</strong> và file <strong>Excel Phiếu lương</strong>.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : 'Lưu Thông Tin'}</span>
            </button>
          </div>
        </form>
      </div>

      <SignaturePadModal
        open={sigPadOpen}
        targetDisplayName={displayName.trim() || targetUsername}
        currentSignatureDataUrl={preparerSignatureDataUrl}
        isCurrentlySigned={preparerSignatureSigned}
        onClose={() => setSigPadOpen(false)}
        onSaveSignature={async (dataUrl, signNow) => {
          setPreparerSignatureDataUrl(dataUrl);
          setPreparerSignatureSigned(signNow);
        }}
        onDeleteSignature={async () => {
          setPreparerSignatureDataUrl('');
          setPreparerSignatureSigned(false);
        }}
      />
    </div>
  );
};
