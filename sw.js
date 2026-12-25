// Service worker: makes the app open instantly and work offline.
// - The page itself (index.html): try the network first so updates show straight away; use the saved copy when offline.
// - Our files carry a ?v= version stamp (tools/release.py), so a saved copy is always the right one: serve it from the cache.
// - Fonts and the Supabase library from CDNs: cache after the first download.
// - Supabase data requests are never cached here (the app keeps its own copy of your data).
const CACHE = 'habit-tracker-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.hostname.endsWith('.supabase.co')) return;

  // the page: network first, saved copy when offline
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('index', copy)); return res; })
        .catch(() => caches.match('index'))
    );
    return;
  }

  const ours = url.origin === location.origin && url.pathname.startsWith('/habit-tracker/');
  const cdn = /(^|\.)fonts\.(googleapis|gstatic)\.com$|^cdn\.jsdelivr\.net$/.test(url.hostname);
  if (!ours && !cdn) return;

  // versioned files, fonts and libraries: cache first
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone();
        caches.open(CACHE).then(async c => {
          await c.put(req, copy);
          // drop older versions of the same file so the cache doesn't grow with every update
          if (ours && url.search) for (const k of await c.keys()) { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) c.delete(k); }
        });
      }
      return res;
    }))
  );
});
