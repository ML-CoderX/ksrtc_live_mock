self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  const { id, title, body, from, to, busId, tripId } = event.data.json();
  const query = new URLSearchParams({ from, to, busId, tripId });
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: id,
      data: { path: '/?' + query + '#/user' },
    }),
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
