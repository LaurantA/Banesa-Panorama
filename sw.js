// Aplikacioni punon edhe pa internet: rrjeti provohet i pari, pastaj kopja e ruajtur.
const C = 'panorama-1';
const FILES = ['./','index.html','style.css','app.js','vendor/fflate.js','vendor/jspdf.js','fonts/Barlow-400.ttf','fonts/Barlow-600.ttf','fonts/Barlow-700.ttf','icons/icon-192.png','icons/icon-512.png','icons/icon-180.png','manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('panorama-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    const old = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(u.origin + u.pathname, r.clone()); return r; });
    if (!old) return net;
    net.catch(() => {});
    return Promise.race([net.catch(() => old), new Promise(r => setTimeout(() => r(old), 2500))]);
  })());
});
