/* GATE EC Hub service worker: lets pages and data you have already opened work offline.
   Always tries the network first, so a fresh deploy shows up straight away; the saved copy
   is only used when the network is down or too slow. Only same-origin files are stored. */
const CACHE = 'gatehub-v1';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'assets/css/style.css', 'assets/js/config.js', 'assets/js/ring.js', 'assets/js/app.js',
  'assets/data/manifest.js', 'assets/img/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // Google sign-in, Firestore, fonts and outside links go straight to the network
  if (/\.pdf$/i.test(url.pathname)) return;           // guide PDFs are large; don't store them
  e.respondWith(networkFirst(req));
});

function networkFirst(req) {
  return caches.open(CACHE).then(cache => new Promise((resolve, reject) => {
    let settled = false;
    const saved = () => cache.match(req, { ignoreSearch: true })
      .then(hit => hit || (req.mode === 'navigate' ? cache.match('index.html') : undefined));
    const slow = setTimeout(() => saved().then(hit => { if (hit && !settled) { settled = true; resolve(hit); } }), 4000);
    fetch(req).then(res => {
      clearTimeout(slow);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
      if (!settled) { settled = true; resolve(res); }
    }).catch(err => {
      clearTimeout(slow);
      saved().then(hit => { if (settled) return; settled = true; if (hit) resolve(hit); else reject(err); });
    });
  }));
}
