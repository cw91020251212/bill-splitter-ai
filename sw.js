/*
 * Service worker for 分帳管家 AI
 * ---------------------------------------------------------------------------
 * Strategy
 *   - App shell (index.html, icons, manifest): cached on install.
 *   - Navigations: network-first, fall back to the cached shell when offline
 *     so the installed app still opens without a connection.
 *   - Same-origin static assets: stale-while-revalidate.
 *   - CDN scripts (React / Tailwind / Babel): cache-first, refreshed in the
 *     background. These are what make the app usable offline.
 *   - AI API calls (openrouter.ai): never cached.
 *
 * Bump CACHE_VERSION whenever you edit index.html so returning users get the
 * new build instead of the cached one.
 */
const CACHE_VERSION = 'v201-claim-no-order-default-20270102';
const SHELL_CACHE = `bill-splitter-shell-${CACHE_VERSION}`;
const ASSET_CACHE = `bill-splitter-assets-${CACHE_VERSION}`;
const CDN_CACHE = `bill-splitter-cdn-${CACHE_VERSION}`;
const KEEP = [SHELL_CACHE, ASSET_CACHE, CDN_CACHE];

const SHELL_URLS = [
  './',
  './index.html',
  './pwa.js',
  './detailed-view.html',
  './claim.html',
  './claim-relay.js',
  './claim-revisions.js',
  './ocr-cascade.js',
  './paddle-ocr-local.js',
  './receipt-adjustments.js',
  './share-config.js',
  './bill-share-api.js',
  './sync-diagnostics.js',
  './card-redaction.js',
  './card-share-review.js',
  './exchange-rates.js',
  './i18n.js',
  './theme.css',
  './ui-refresh.css',
  './tutorial.js',
  './tutorial.css',
  './assets/tutorial/receipt-zh.jpg',
  './assets/tutorial/items-zh.jpg',
  './assets/tutorial/claims-zh.jpg',
  './assets/tutorial/split-zh.jpg',
  './assets/tutorial/payments-zh.jpg',
  './assets/tutorial/results-zh.jpg',
  './assets/tutorial/report-options-zh.jpg',
  './assets/tutorial/receipt-en.jpg',
  './assets/tutorial/items-en.jpg',
  './assets/tutorial/claims-en.jpg',
  './assets/tutorial/split-en.jpg',
  './assets/tutorial/payments-en.jpg',
  './assets/tutorial/results-en.jpg',
  './assets/tutorial/report-options-en.jpg',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/favicon.ico',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-16.png',
  './apple-touch-icon.png',
  './favicon.ico'
];

// Hosts whose responses must never be stored.
const NO_CACHE_HOSTS = [
  'openrouter.ai',
  'static.cloudflareinsights.com',
  'ntfy.sh'
];

// CDN hosts worth caching for offline use.
const CDN_HOSTS = ['cdn.tailwindcss.com', 'unpkg.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // addAll() rejects wholesale if any single request fails, so cache
      // entries individually and tolerate misses.
      await Promise.all(
        SHELL_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      );
      // First installs activate normally. Replacements wait for the user's
      // SKIP_WAITING message so an active draft is not interrupted.
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith('bill-splitter-') && !KEEP.includes(n))
          .map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

// Allows the page to trigger an immediate update.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  throw new Error('offline and not cached');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (!/^https?:$/.test(url.protocol)) return;
  if (NO_CACHE_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))) {
    return; // straight to network, never stored
  }

  // Native media playback needs byte-range requests; leave MP4 streaming to the browser.
  if (url.pathname.toLowerCase().endsWith('.mp4')) return;

  // Page navigations: network first, cached shell as offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          // Revalidate the browser HTTP cache too (GitHub Pages uses max-age).
          const fresh = await fetch(request, { cache: 'no-cache' });
          const cache = await caches.open(SHELL_CACHE);
          const path = new URL(request.url).pathname;
          const cacheKey = path.endsWith('/detailed-view.html')
            ? new URL('./detailed-view.html', self.location).toString()
            : path.endsWith('/claim.html')
              ? new URL('./claim.html', self.location).toString()
              : new URL('./index.html', self.location).toString();
          cache.put(cacheKey, fresh.clone()).catch(() => {});
          return fresh;
        } catch (e) {
          const cache = await caches.open(SHELL_CACHE);
          const requestPath = new URL(request.url).pathname;
          const requestedPage = requestPath.endsWith('/claim.html')
            ? new URL('./claim.html', self.location).toString()
            : requestPath.endsWith('/detailed-view.html')
              ? new URL('./detailed-view.html', self.location).toString()
              : new URL('./index.html', self.location).toString();
          return (
            (await cache.match(requestedPage)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            new Response(
              '<!doctype html><meta charset="utf-8"><title>離線</title>' +
                '<body style="font-family:system-ui;padding:2rem;text-align:center">' +
                '<h1>📴 目前離線</h1><p>請連上網絡後重新開啟分帳管家 AI。</p></body>',
              { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
            )
          );
        }
      })()
    );
    return;
  }

  if (CDN_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))) {
    event.respondWith(
      staleWhileRevalidate(request, CDN_CACHE).catch(() => Response.error())
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      staleWhileRevalidate(request, ASSET_CACHE).catch(async () => {
        // The precached shell has canonical URLs; versioned local assets must
        // still work offline immediately after installing an update.
        const shell = await caches.open(SHELL_CACHE);
        return (await shell.match(request, { ignoreSearch: true })) || Response.error();
      })
    );
  }
});
