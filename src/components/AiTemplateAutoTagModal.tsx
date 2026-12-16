import React from 'react';
import { X } from 'lucide-react';
import { ToastType } from '../types';
import { CustomWordTemplateMeta } from '../utils/wordTemplateStore';
import {
  AiTemplateBuilderPanel,
  AutoTagTemplateSource,
} from './AiTemplateBuilderPanel';

export type { AutoTagTemplateSource };

interface AiTemplateAutoTagModalProps {
  isOpen: boolean;
  onClose: () => void;
  templateSource: AutoTagTemplateSource | null;
  ownerUsername: string;
  services?: string[];
  onSavedTemplate: (
    savedMeta: CustomWordTemplateMeta,
    appliedCount: number
  ) => Promise<void> | void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AiTemplateAutoTagModal: React.FC<AiTemplateAutoTagModalProps> = ({
  isOpen,
  onClose,
  templateSource,
  ownerUsername,
  services = [],
  onSavedTemplate,
  showToast,
}) => {
  if (!isOpen || !templateSource) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Khung sửa và AI gắn biến hợp đồng mẫu"
    >
      <div className="relative bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute top-3 right-3 z-20 w-8 h-8 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <AiTemplateBuilderPanel
          ownerUsername={ownerUsername}
          services={services}
          initialSource={templateSource}
          isModal
          onCancel={onClose}
          onSavedTemplate={async (savedMeta, appliedCount) => {
            await onSavedTemplate(savedMeta, appliedCount);
            onClose();
          }}
          showToast={showToast}
        />
      </div>
    </div>
  );
};
