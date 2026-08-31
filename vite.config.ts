import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

// The library, the reader and the PDF engine must all survive with no
// connection (spec §35). Discovery is the only part that needs the network,
// and it degrades to an explicit offline state rather than breaking.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'icon-32.png', 'icon-180.png'],
      manifest: {
        name: 'Folio — your reading room',
        short_name: 'Folio',
        description: 'Read your PDFs like books. Keep them close, private, and available offline.',
        id: '/',
        start_url: '/library',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f2ece1',
        theme_color: '#f2ece1',
        categories: ['books', 'education', 'productivity'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The pdf.js worker is ~1.4MB and is the one asset the reader cannot
        // work without, so the precache limit has to clear it. Precaching it
        // is the whole reason a book can be opened with no connection.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // wav covers the page-turn sample (~113KB): the reader is meant to
        // sound the same offline, and without it the turn silently drops to
        // the synthesised fallback. webp covers the backdrops, which are a few
        // KB each and are the surface the whole reader is shown against.
        globPatterns: ['**/*.{js,mjs,css,html,woff2,png,svg,ico,wav,webp}'],
        // Every in-app route is client-side; without this, opening
        // /library directly while offline would 404 against the shell.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // Discovery covers: show what we have instantly, refresh quietly.
            urlPattern: /^https:\/\/covers\.openlibrary\.org\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'openlibrary-covers',
              expiration: { maxEntries: 240, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Search results are worth a short cache so going back is instant,
            // but they must never be served stale enough to look broken.
            urlPattern: /^https:\/\/openlibrary\.org\/(search|subjects)\.json.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'openlibrary-api',
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
        // A book download is tens of megabytes and belongs in IndexedDB, not
        // in the HTTP cache.
        navigationPreload: false,
      },
      // No service worker in `npm run dev`, on purpose: a SW that caches during
      // development is a reliable way to spend an afternoon looking at a change
      // that has already been made.
      //
      // The consequence is worth knowing, because it looks like a bug: on the
      // dev server there is no manifest link and no service worker, so the
      // browser will NEVER offer to install the app there — `/manifest.webmanifest`
      // and `/sw.js` both fall through to the SPA shell and come back as HTML.
      // To exercise installation, build and serve it: `npm run build && npm run preview`.
      devOptions: { enabled: false },
    }),
  ],
  build: {
    // Backdrops are 2–5KB each, which puts three of the four under Vite's
    // inline threshold — so they would land as base64 inside the main bundle,
    // a third larger than the file and paid for on first load whether or not
    // the reader ever leaves the default. As real files they are fetched once,
    // cached by the service worker, and the entry chunk stays as it was.
    assetsInlineLimit: (file: string) => (file.endsWith('.webp') ? false : undefined),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    // pdf.js ships its worker as a separate entry; let Vite pre-bundle the
    // main entry only so the ?url worker import stays intact.
    exclude: ['pdfjs-dist/build/pdf.worker.min.mjs'],
  },
})
