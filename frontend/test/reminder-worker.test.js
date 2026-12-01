import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

test('Web Push displays one tagged notification and opens the selected trip on click', async () => {
  const script = await readFile(
    new URL('../public/sw.js', import.meta.url),
    'utf8',
  );
  const origin = 'http://localhost:5173';
  const listeners = new Map();
  const notifications = [];
  const opened = [];
  let savedLanguage = 'en';
  runInNewContext(script, {
    URL,
    URLSearchParams,
    self: {
      location: { origin },
      caches: {
        open: async () => ({
          match: async () => ({ text: async () => savedLanguage }),
        }),
      },
      addEventListener: (name, listener) => listeners.set(name, listener),
      registration: {
        showNotification: async (title, options) =>
          notifications.push({ title, ...options }),
      },
      clients: {
        matchAll: async () => [],
        openWindow: async (url) => opened.push(url),
      },
    },
  });
  const payload = {
    id: 'reminder-id',
    from: 'shiroor',
    to: 'kundapur',
    busId: 'fleet-03',
    tripId: 'fleet-03:12345:0',
    title: 'Karavali boarding reminder',
    body: 'Head to Shiroor.',
  };
  let task;
  function waitUntil(promise) {
    task = promise;
  }
  listeners.get('push')({ data: { json: () => payload }, waitUntil });
  await task;
  assert.equal(notifications.length, 1);
  const [notification] = notifications;
  assert.equal(notification.tag, payload.id);
  assert.equal(notification.title, payload.title);
  assert.equal(notification.body, payload.body);
  let closed = false;
  listeners.get('notificationclick')({
    notification: {
      ...notification,
      close: () => {
        closed = true;
      },
    },
    waitUntil,
  });
  await task;
  assert.equal(closed, true);
  const target = new URL(opened[0]);
  assert.equal(target.hash, '#/user');
  assert.equal(target.origin, origin);
  for (const name of ['from', 'to', 'busId', 'tripId'])
    assert.equal(target.searchParams.get(name), payload[name]);
  savedLanguage = 'kn';
  const kn = { title: 'ಬಸ್ ಹತ್ತುವ ಜ್ಞಾಪನೆ', body: 'ಶಿರೂರು ನಿಲ್ದಾಣಕ್ಕೆ ಬನ್ನಿ.' };
  listeners.get('push')({
    data: { json: () => ({ ...payload, kn }) },
    waitUntil,
  });
  await task;
  assert.equal(notifications[1].lang, 'kn');
  assert.equal(notifications[1].body, kn.body);
  assert.equal(notifications[1].data.path, notification.data.path);
});
