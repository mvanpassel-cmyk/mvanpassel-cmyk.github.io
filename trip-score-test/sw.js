// Offline support for the test page. Safari asks for audio in byte ranges, so cached audio is sliced here.
const CACHE = "trip-score-test-v1";
const FILES = ["./", "index.html", "dreamy.mp3", "manifest.webmanifest", "icon-180.png", "icon-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("trip-score-test-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
async function audio(req) {
  const hit = await caches.match(req.url, { cacheName: CACHE });
  if (!hit) return fetch(req);
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m) return hit;
  const b = await hit.blob(), from = +m[1], to = m[2] ? Math.min(+m[2], b.size - 1) : b.size - 1;
  if (from >= b.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${b.size}` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Content-Length": to - from + 1, "Content-Range": `bytes ${from}-${to}/${b.size}` } });
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.endsWith(".mp3")) { e.respondWith(audio(e.request)); return; }
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
