import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  return {
    base: command === 'build' ? './' : '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: './',
          name: 'Quản Lý Công Việc VNPT',
          short_name: 'QLCV VNPT',
          description:
            'Hệ thống theo dõi hợp đồng, công nợ, nhắc gia hạn và tính lương/hoa hồng tự động VNPT.',
          theme_color: '#005AAB',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
          // Precache ONLY the lightweight core shell so SW installation never fires a 100+ request burst.
          globPatterns: ['index.html', 'manifest.webmanifest', 'icon.svg'],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/.*\.(?:js|css)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'app-assets-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/(?:fonts|src\/assets)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'local-media-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      chunkSizeWarningLimit: 5000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalized = id.replace(/\\/g, '/');
            if (normalized.includes('/node_modules/')) {
              if (normalized.includes('/react-dom/') || normalized.includes('/react/') || normalized.includes('/scheduler/')) {
                return 'vendor-react';
              }
              if (normalized.includes('/lucide-react/')) {
                return 'vendor-icons';
              }
              if (normalized.includes('/firebase/') || normalized.includes('/@firebase/')) {
                return 'vendor-firebase';
              }
              if (normalized.includes('/xlsx/')) {
                return 'vendor-xlsx';
              }
              if (
                normalized.includes('/docx/') ||
                normalized.includes('/docxtemplater/') ||
                normalized.includes('/pizzip/') ||
                normalized.includes('/docx-preview/')
              ) {
                return 'vendor-docx';
              }
              if (
                normalized.includes('/pdf-lib/') ||
                normalized.includes('/@pdf-lib/') ||
                normalized.includes('/pdfjs-dist/')
              ) {
                return 'vendor-pdf';
              }
              if (normalized.includes('/jspdf/') || normalized.includes('/html2canvas')) {
                return 'vendor-canvas';
              }
            }
            if (
              normalized.includes('/src/components/DesktopMiniRail.') ||
              normalized.includes('/src/components/TodayFocusStrip.') ||
              normalized.includes('/src/components/MobileBottomNav.') ||
              normalized.includes('/src/components/PWAInstallButton.') ||
              normalized.includes('/src/components/LeftSidebarDrawer.')
            ) {
              return 'workspace-shell';
            }
          },
        },
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'lucide-react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
      ],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
