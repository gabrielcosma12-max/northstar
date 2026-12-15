// rede primeiro; sem internet, usa a última cópia
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const nosso = u.origin === location.origin || u.href.startsWith('https://www.gstatic.com/firebasejs/');
  if (e.request.method !== 'GET' || !nosso) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open('ns-v1').then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
