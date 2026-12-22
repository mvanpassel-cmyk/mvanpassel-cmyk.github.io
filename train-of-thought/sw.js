// Train of Thought — offline shell. Lessons you make live in IndexedDB; this caches the page,
// the starter scripts and the fonts so the app opens in a tunnel.
const V = 'tot-v1';
const SHELL = [
  './', './index.html', './app.js', './manifest.webmanifest', './library/index.json',
  '/logos/train-of-thought.svg', '/logos/train-of-thought-32.png', '/logos/train-of-thought-180.png', '/logos/train-of-thought-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await c.addAll(SHELL);
    try {
      const idx = await (await fetch('./library/index.json', { cache: 'no-cache' })).json();
      await Promise.all((idx.lessons || []).map(l => c.add(`./library/${l.id}.json`).catch(() => {})));
    } catch {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== V) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Network first with a short timeout (so updates arrive), cache as fallback.
async function networkFirst(req) {
  const c = await caches.open(V);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 3000))]);
    if (res && res.ok) c.put(req, res.clone());
    return res;
  } catch {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
    return Response.error();
  }
}
async function cacheFirst(req) {
  const c = await caches.open(V);
  const hit = await c.match(req);
  if (hit) return hit;
  try { const res = await fetch(req); if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; }
  catch { return Response.error(); }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return e.respondWith(cacheFirst(req));
  if (url.origin !== location.origin) return;            // the relay, GoatCounter: straight to the network
  if (url.pathname.startsWith('/logos/train-of-thought')) return e.respondWith(cacheFirst(req));
  if (url.pathname.startsWith('/train-of-thought/') && !url.pathname.includes('/worker/')) return e.respondWith(networkFirst(req));
});
