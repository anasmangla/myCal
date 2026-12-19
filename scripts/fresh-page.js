// Network only. Never cache a calendar, inspect form data, or handle other sites.
// An older HTML copy may be pinned at the edge even after the hosting cache is cleared.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const r = event.request;
  if (r.mode !== 'navigate' || r.method !== 'GET') return;
  const scope = new URL(self.registration.scope),
    url = new URL(r.url);
  if (
    url.origin !== scope.origin ||
    (url.pathname !== scope.pathname && url.pathname !== scope.pathname + 'index.html')
  )
    return;
  const entry = new URL('index.html', scope);
  entry.searchParams.set('open', crypto.randomUUID());
  event.respondWith(fetch(entry, { cache: 'no-store', credentials: 'same-origin' }).catch(() => fetch(r)));
});
