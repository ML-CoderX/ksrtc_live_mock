self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  const payload = event.data.json();
  const { id, from, to, busId, tripId } = payload;
  const query = new URLSearchParams({ from, to, busId, tripId });
  event.waitUntil(
    (async () => {
      let language = 'en';
      if (payload.kn && self.caches) {
        try {
          const cache = await self.caches.open('karavali-preferences');
          const saved = await cache.match('/language');
          if (saved && (await saved.text()) === 'kn') language = 'kn';
        } catch {
          /* Display the default payload when storage is unavailable. */
        }
      }
      const { title, body } = language === 'kn' ? payload.kn : payload;
      await self.registration.showNotification(title, {
        body,
        lang: language,
        tag: id,
        data: { path: '/?' + query + '#/user' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data.path, self.location.origin);
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const openJourney = tabs.find((tab) => tab.url === target.href);
      if (openJourney) return openJourney.focus();
      return self.clients.openWindow(target.href);
    })(),
  );
});
