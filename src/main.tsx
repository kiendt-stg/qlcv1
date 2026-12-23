import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
}

const CHUNK_RELOAD_KEY = 'vnpt_chunk_reload_at';

function isDynamicImportErrorMessage(msg: string): boolean {
  const lower = String(msg || '').toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('loading chunk') ||
    lower.includes('chunkloaderror') ||
    lower.includes('unable to preload css')
  );
}

if (typeof window !== 'undefined') {
  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('_cb')) {
      currentUrl.searchParams.delete('_cb');
      window.history.replaceState(null, '', currentUrl.toString());
    }
  } catch {
    // ignore URL cleanup error
  }
}

async function clearStaleCachesAndReload(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
    }
  } catch {
    // ignore SW unregister error
  }
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore cache cleanup error
  }
  try {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_cb', String(Date.now()));
    window.location.replace(nextUrl.toString());
    return;
  } catch {
    // fallback to standard reload
  }
  window.location.reload();
}

function tryAutoRecoverStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Number.isFinite(last) && Date.now() - last < 15_000) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    void clearStaleCachesAndReload();
    return true;
  } catch {
    return false;
  }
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
    const rawMsg = error?.message || 'Đã xảy ra sự cố hiển thị ngoài dự kiến.';
    if (isDynamicImportErrorMessage(rawMsg)) {
      tryAutoRecoverStaleChunk();
    }
    return {
      hasError: true,
      errorMessage: rawMsg,
    };
  }

  render() {
    if (this.state.hasError) {
      const isChunkErr = isDynamicImportErrorMessage(this.state.errorMessage);
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4 text-center">
            <h1 className="text-base font-bold text-slate-900">
              {isChunkErr ? 'Ứng dụng vừa có bản cập nhật mới' : 'Ứng dụng gặp lỗi tạm thời'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isChunkErr
                ? 'Phiên bản giao diện đang mở đã cũ hoặc kết nối tải mô-đun bị gián đoạn. Bấm nút bên dưới để đồng bộ lại phiên bản mới nhất.'
                : this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => void clearStaleCachesAndReload()}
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
            if (k.includes('workbox') || k.includes('app-assets')) void caches.delete(k);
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
