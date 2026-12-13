// WatchParty Vite config. D23 item 4: this file must import nothing from src/
// (scripts/check-architecture.mjs fails the build if it does).
// Do NOT set `envPrefix`: only VITE_* may reach the bundle (doc 05 §4).
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),

    // ===== PWA block: owned by pwa-engineer (Kai), wave 3 (doc 04). =====
    // Caching rules (doc 04 §4): never cache Supabase or /auth/*; /api/matches is stale-while-revalidate.
    VitePWA({
      strategies: 'generateSW',
      registerType: 'autoUpdate', // a new deploy takes over on the next visit (prompt mode left people on old versions)
      // CSP has script-src 'self' (doc 05 §5): no inline register script.
      // The app registers the worker itself via `virtual:pwa-register` (src/pwa/).
      injectRegister: false,
      // public/ files (icons, offline.html) are copied by Vite; offline.html is precached below.
      manifest: {
        id: '/',
        name: 'WatchParty \u2013 Soccer bars in South Florida',
        short_name: 'WatchParty',
        description: 'Find bars and restaurants in South Florida showing the match, with sound on or off and specials.',
        lang: 'en-US',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F3F5FB',
        theme_color: '#F3F5FB',
        categories: ['sports', 'food', 'lifestyle'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Bar owner dashboard', url: '/owner' }],
      },
      workbox: {
        // Precache the app shell (hashed js/css, index.html, offline.html, manifest).
        globPatterns: ['**/*.{js,css,html,webmanifest}'],
        navigateFallback: '/index.html',
        // Auth and API navigations are never answered by the precached shell (doc 04 §4.1).
        navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true, // with skipWaiting (autoUpdate): the new worker controls open pages at once
        runtimeCaching: [
          {
            // Full-page /auth/* loads: network only; offline falls back to the precached offline.html.
            // Never read from or write to a cache. Handler code is serialized into sw.js: keep it self-contained.
            urlPattern: ({ request, url }) => request.mode === 'navigate' && url.pathname.startsWith('/auth/'),
            handler: 'NetworkOnly',
            options: {
              plugins: [
                {
                  handlerDidError: async () =>
                    (await caches.match('/offline.html', { ignoreSearch: true })) ?? Response.error(),
                },
              ],
            },
          },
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
          {
            // Agent Console and any other function call besides /api/matches: never cached.
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && url.pathname.startsWith('/api/') && url.pathname !== '/api/matches',
            handler: 'NetworkOnly',
          },
          // Team badges (r2.thesportsdb.com) are NOT handled by the service worker: a SW fetch() is governed by
          // connect-src, which does not list that host, so every badge failed. The browser loads them directly
          // under img-src and keeps them in its HTTP cache.
        ],
      },
      devOptions: { enabled: false },
    }),
    // ===== end PWA block =====
  ],
});
