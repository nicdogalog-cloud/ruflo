// Offline shell for the Crease Cam app. Network first (with a short wait), cache as fallback.
const CACHE = 'creasecam-app-v17';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'store.js', 'camera.js', 'balls.js', 'coach.js', 'clipcut.js', 'review.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const NET_WAIT = 3000; // at the nets with weak signal, don't hang: use the saved copy after 3 s
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'creasecam-coach').map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // The coach checker (downloaded once) is kept so it works at nets with no signal.
  // Fonts are kept the same way, so the app never waits on them with weak signal.
  if (/cdn\.jsdelivr\.net\/npm\/@mediapipe|storage\.googleapis\.com\/mediapipe-models|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(e.request.url)) {
    e.respondWith(caches.open('creasecam-coach').then((c) => c.match(e.request).then((m) => m || fetch(e.request).then((r) => {
      if (r.ok && r.status === 200 && r.type !== 'opaque') c.put(e.request, r.clone());
      return r;
    }))));
    return;
  }
  const sameOrigin = new URL(e.request.url).origin === location.origin;
  // Keeps running even if the timeout wins, so the cache still gets the fresh copy.
  const net = fetch(e.request).then((r) => {
    if (r.ok && sameOrigin) { const copy = r.clone(); return caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {}).then(() => r); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const fromCache = () => caches.match(e.request).then((m) => m || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined));
  e.respondWith((async () => {
    let timer;
    const timeout = new Promise((res) => { timer = setTimeout(() => res('timeout'), NET_WAIT); });
    try {
      const r = await Promise.race([net, timeout]);
      if (r !== 'timeout') return r;
    } catch (err) {
      const m = await fromCache();
      if (m) return m;
      throw err; // not saved: pass the network error on
    } finally { clearTimeout(timer); }
    // Too slow: use the saved copy if there is one, otherwise keep waiting for the network.
    return (await fromCache()) || net;
  })());
});
