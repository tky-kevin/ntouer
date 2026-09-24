import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  server: {
    proxy: { '/api': process.env.DEV_API_TARGET || 'http://127.0.0.1:8787' },
  },
  plugins: [
    react(),
    VitePWA({
      // Activate downloaded updates silently; the next navigation uses the new shell.
      // No virtual register import: do not force-reload a page during login or editing.
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        id: '/',
        name: mode === 'staging' ? '海大人 NTOUer 測試版' : '海大人 NTOUer',
        short_name: mode === 'staging' ? '海大人測試' : '海大人',
        lang: 'zh-TW',
        description: '海大人的課表、成績與校園行程',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#101820',
        background_color: '#101820',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,woff2}'],
        navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        // No runtime caching: API responses and credentials must never enter Cache Storage.
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
}));
