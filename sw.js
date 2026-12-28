// Punon pa internet. Çdo version ruhet i plotë, që skedarët të mos përzihen.
const C = 'panorama-2';
const FILES = ['./','index.html','style.css','app.js','vendor/fflate.js','vendor/jspdf.js','fonts/Barlow-400.ttf','fonts/Barlow-600.ttf','fonts/Barlow-700.ttf','icons/icon-192.png','icons/icon-512.png','icons/icon-180.png','manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('panorama-') && k !== C) await caches.delete(k);
  await self.clients.claim();
  for (const c of await self.clients.matchAll()) c.postMessage({ v: C });
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
