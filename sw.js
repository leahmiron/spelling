// Keeps the app and its recordings on the device, so that it opens and works without internet.
// VERSION and SHELL are filled in by _dev/tools/build.py: run it after any change to the app.
const VERSION = '3464a510';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'spell.js', 'words.js', 'manifest.webmanifest', 'fonts/gveret-levin.woff2', 'fonts/rubik-hebrew.woff2', 'fonts/rubik-latin.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon.svg'];
const APP = 'kan-kotvim-app-' + VERSION, SOUND = 'kan-kotvim-sound';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('kan-kotvim-app-') && k !== APP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/audio/')) { e.respondWith(sound(e.request.url)); return; }
  e.respondWith(caches.open(APP).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
// The app sends the recordings of the open level: store them quietly, a few at a time.
self.addEventListener('message', e => {
  if (!e.data || !Array.isArray(e.data.keep)) return;
  const list = e.data.keep.map(u => new URL(u, self.registration.scope).href);
  const worker = async () => { while (list.length) await sound(list.shift()).catch(() => {}); };
  e.waitUntil(Promise.all([worker(), worker(), worker()]));
});
// A recording never changes under the same name, so a stored one is always good.
async function sound(url) {
  const c = await caches.open(SOUND), hit = await c.match(url);
  if (hit) return hit;
  const r = await fetch(url);
  if (r.ok) await c.put(url, r.clone());
  return r;
}
