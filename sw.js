// Service worker: makes the app open instantly and work offline.
// tools/release.py fills in the version and the file list, so each release is saved whole, and old ones are cleared out.
const VERSION = '20261230235327';
const FILES = ["css/styles.css?v=20261230235327", "js/app.js?v=20261230235327", "js/auth.js?v=20261230235327", "js/color.js?v=20261230235327", "js/config.js?v=20261230235327", "js/dates.js?v=20261230235327", "js/marks.js?v=20261230235327", "js/outbox.js?v=20261230235327", "js/settings.js?v=20261230235327", "js/stats.js?v=20261230235327", "js/store.js?v=20261230235327", "js/study.js?v=20261230235327", "js/supabase.js?v=20261230235327", "js/theme.js?v=20261230235327", "js/tracker.js?v=20261230235327", "js/ui.js?v=20261230235327", "js/vendor/supabase.js?v=20261230235327", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png"];
const APP = 'app-' + VERSION, FONTS = 'fonts-1';

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(APP);
  await c.put('index', await fetch('./index.html', { cache: 'reload' }));
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== APP && k !== FONTS) await caches.delete(k);
  await self.clients.claim();
})()));

/** The newest page from the internet, or the saved one if that is slow or impossible. */
async function page() {
  const saved = caches.match('index');
  const fresh = fetch('./index.html', { cache: 'no-cache' }).then(async r => { if (!r.ok) throw r; (await caches.open(APP)).put('index', r.clone()); return r; });
  const slow = new Promise(r => setTimeout(r, 2500)).then(() => saved);
  try { return await Promise.race([fresh, slow]) || await fresh; } catch { return await saved || Response.error(); }
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') return e.respondWith(page());
  const ours = url.origin === location.origin && url.href.startsWith(self.registration.scope) && !url.pathname.endsWith('index.html');
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!ours && !font) return; // your data always comes from the database, never from here
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(font ? FONTS : APP).then(c => c.put(req, copy)); }
    return res;
  })));
});
