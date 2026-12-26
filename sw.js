// Para publicar uma atualização: aumente CACHE_VERSION.
const CACHE_VERSION = 'v12';
const CACHE = `app-pessoal-${CACHE_VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/date.js',
  './js/water.js',
  './js/routine.js',
  './js/agenda.js',
  './js/gym.js',
  './js/gymcalc.js',
  './js/photos.js',
  './js/backup.js',
  './js/config.js',
  './js/push.js',
  './js/storage.js',
  './js/tabs/rotina.js',
  './js/tabs/agua.js',
  './js/tabs/agenda.js',
  './js/tabs/academia.js',
  './js/tabs/gymcalc.js',
  './js/tabs/backup.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/logo.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('app-pessoal-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then(hit => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    }),
  );
});

// Alarme do descanso: o servidor manda um push sem corpo quando o tempo acaba.
// No iOS toda notificação push precisa mostrar algo, por isso o texto é fixo aqui.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Descanso acabou', {
    body: 'Hora da próxima série 💪',
    tag: 'descanso',
    renotify: true,
    icon: './icons/icon-192.png',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const open = list.find(c => 'focus' in c);
      return open ? open.focus() : self.clients.openWindow('./');
    }),
  );
});
