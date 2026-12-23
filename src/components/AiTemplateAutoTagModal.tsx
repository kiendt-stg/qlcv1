import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { ToastType } from '../types';
import { CustomWordTemplateMeta } from '../utils/wordTemplateStore';
import type { AutoTagTemplateSource } from './AiTemplateBuilderPanel';

const LazyAiTemplateBuilderPanel = lazy(() =>
  import('./AiTemplateBuilderPanel').then((m) => ({
    default: m.AiTemplateBuilderPanel,
  }))
);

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
  const [isFullscreen, setIsFullscreen] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setIsFullscreen(true);
    }
  }, [isOpen, templateSource]);

  if (!isOpen || !templateSource) return null;

  return (
    <div
      className={`fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-4'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Khung sửa và AI gắn biến hợp đồng mẫu"
    >
      <div
        className={`relative bg-white flex flex-col overflow-hidden transition-all ${
          isFullscreen
            ? 'w-screen h-screen rounded-none border-0 shadow-none'
            : 'rounded-lg border border-slate-200 shadow-2xl w-full max-w-7xl h-[92vh]'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="hidden"
        >
          <X className="w-4 h-4" />
        </button>

        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-8 text-xs font-semibold text-slate-600 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#005aab]" />
              <span>Đang mở trình chỉnh sửa &amp; gắn biến...</span>
            </div>
          }
        >
          <LazyAiTemplateBuilderPanel
            ownerUsername={ownerUsername}
            services={services}
            initialSource={templateSource}
            isModal
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((v) => !v)}
            onCancel={onClose}
            onSavedTemplate={async (savedMeta, appliedCount) => {
              await onSavedTemplate(savedMeta, appliedCount);
              onClose();
            }}
            showToast={showToast}
          />
        </Suspense>
      </div>
    </div>
  );
};
