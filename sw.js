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
  './js/config.js',
  './js/cloud.js',
  './js/widgets-screen.js',
  './js/push.js',
  './js/rest.js',
  './js/storage.js',
  './js/tabs/rotina.js',
  './js/tabs/agua.js',
  './js/tabs/agenda.js',
  './js/tabs/academia.js',
  './js/tabs/gymcalc.js',
  './widget/organizer.js',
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

// Push com texto = aviso da Agenda ({ title, body, tag, tab }). Push vazio = alarme do descanso.
// No iOS toda notificação push precisa mostrar algo, por isso o descanso é também o que aparece se o texto vier ruim.
function pushMessage(data) {
  try {
    const m = data?.json();
    if (m && typeof m.title === 'string') return m;
  } catch { /* sem texto */ }
  return null;
}

self.addEventListener('push', event => {
  const m = pushMessage(event.data);
  const icon = './icons/icon-192.png';
  event.waitUntil(m
    ? self.registration.showNotification(m.title, { body: m.body, tag: m.tag, icon, data: { tab: m.tab } })
    : self.registration.showNotification('Descanso acabou', { body: 'Hora da próxima série 💪', tag: 'descanso', renotify: true, icon }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const tab = event.notification.data?.tab;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const open = list.find(c => 'focus' in c);
      if (!open) return self.clients.openWindow(tab ? `./?aba=${tab}` : './');
      if (tab) open.postMessage({ tab });
      return open.focus();
    }),
  );
});
