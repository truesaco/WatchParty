// WatchParty Vite config. D23 item 4: this file must import nothing from src/
// (scripts/check-architecture.mjs fails the build if it does).
// Do NOT set `envPrefix`: only VITE_* may reach the bundle (doc 05 §4).
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),

    // ===== PWA block: owned by pwa-engineer (Kai), finished in wave 3 (doc 04). =====
    // Everything between these markers is a minimal stub. Keep the caching rules
    // (doc 04 §4): never cache Supabase or /auth/*; /api/matches is stale-while-revalidate.
    VitePWA({
      strategies: 'generateSW',
      registerType: 'prompt',
      // CSP has script-src 'self' (doc 05 §5): no inline register script.
      // The app registers the worker itself via `virtual:pwa-register` (wave 3).
      injectRegister: false,
      manifest: {
        name: 'WatchParty',
        short_name: 'WatchParty',
        description: 'Find a bar in South Florida showing your match.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [], // TODO(Kai, wave 3): 192/512 + maskable + apple-touch-icon
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname === '/api/matches',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'api-matches',
              expiration: { maxEntries: 20, maxAgeSeconds: 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Every Supabase call (REST, RPC, Auth): network only, never cached (doc 04 §4).
            urlPattern: ({ url }) =>
              url.hostname.endsWith('.supabase.co') || url.origin === 'http://127.0.0.1:54321',
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: { enabled: false },
    }),
    // ===== end PWA block =====
  ],
});
