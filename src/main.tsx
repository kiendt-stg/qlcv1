import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  BoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra sự cố hiển thị ngoài dự kiến.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4 text-center">
            <h1 className="text-base font-bold text-slate-900">
              Ứng dụng gặp lỗi tạm thời
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 px-4 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-semibold cursor-pointer"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// In dev / AI Studio preview, unregister any stale dev-sw.js/sw.js so Workbox never triggers precache bursts or stale caches
const isDevPreviewHost =
  typeof window !== 'undefined' && window.location.hostname.includes('ais-dev-');
if ((import.meta.env.DEV || isDevPreviewHost) && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      let hadDevSw = false;
      for (const reg of regs) {
        const scriptUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
        if (scriptUrl.includes('dev-sw') || scriptUrl.includes('sw.js')) {
          hadDevSw = true;
          void reg.unregister();
        }
      }
      if (hadDevSw && typeof caches !== 'undefined') {
        caches.keys().then((keys) => {
          keys.forEach((k) => {
            if (k.includes('workbox')) void caches.delete(k);
          });
        });
      }
    })
    .catch(() => {
      // ignore SW cleanup errors
    });
}

const rootEl = document.getElementById('root');

if (typeof window !== 'undefined' && rootEl) {
  window.addEventListener('error', (event) => {
    if (rootEl.childElementCount > 0) return;
    const msg = event?.error?.message || event?.message || 'Lỗi khởi chạy trình duyệt không xác định.';
    rootEl.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'min-h-screen bg-slate-50 flex items-center justify-center p-4';
    const card = document.createElement('div');
    card.className = 'max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-3 text-center';
    const title = document.createElement('h1');
    title.className = 'text-base font-bold text-slate-900';
    title.textContent = 'Không thể khởi chạy giao diện';
    const desc = document.createElement('p');
    desc.className = 'text-xs text-slate-600 leading-relaxed break-words';
    desc.textContent = String(msg);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'h-9 px-4 rounded-lg bg-[#005aab] text-white text-xs font-semibold cursor-pointer';
    btn.textContent = 'Tải lại ứng dụng';
    btn.onclick = () => window.location.reload();
    card.append(title, desc, btn);
    wrap.append(card);
    rootEl.append(wrap);
  });
}

createRoot(rootEl!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
