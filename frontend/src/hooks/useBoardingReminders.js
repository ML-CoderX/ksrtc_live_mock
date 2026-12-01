import { useEffect, useRef, useState } from 'react';

const tokenKey = 'karavali.reminder-token';
const supportsPush = () =>
  window.isSecureContext &&
  'Notification' in window &&
  'PushManager' in window &&
  'serviceWorker' in navigator;

async function preparePush(signal) {
  const [response] = await Promise.all([
    fetch('/api/reminders/key', { signal }),
    navigator.serviceWorker.register('/sw.js'),
  ]);
  if (!response.ok) throw new Error('Push key unavailable');
  const { publicKey } = await response.json();
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(
    atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')),
    (char) => char.charCodeAt(0),
  );
  return { pushManager, key };
}

async function request(path, token, options = {}) {
  return fetch('/api/reminders' + path, {
    ...options,
    headers: { 'X-Reminder-Token': token, ...options.headers },
    signal: options.signal ?? AbortSignal.timeout(8000),
  });
}

function readToken() {
  try {
    return localStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}

export default function useBoardingReminders(active) {
  const [token, setToken] = useState(readToken);
  const [reminders, setReminders] = useState([]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(null);
  const [setupAttempt, setSetupAttempt] = useState(0);
  const mutation = useRef(false);
  const version = useRef(0);

  useEffect(() => {
    if (!active || !supportsPush()) return;
    const controller = new AbortController();
    preparePush(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then((value) => {
        if (!controller.signal.aborted) setSetup(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSetup({ failed: true });
      });
    return () => controller.abort();
  }, [active, setupAttempt]);

  useEffect(() => {
    if (!active || !token) return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      const revision = version.current;
      try {
        const response = await request('', token, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(5000),
          ]),
        });
        if (response.ok) {
          const data = await response.json();
          if (
            !controller.signal.aborted &&
            !mutation.current &&
            version.current === revision
          )
            setReminders(data);
        }
      } catch {
        // Keep the last known reminders visible during a brief disconnection.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 2500);
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, token]);

  async function change(kind, action) {
    if (mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch {
      setMessage({ key: 'reminderError', kind });
    } finally {
      version.current++;
      mutation.current = false;
      setBusy(false);
    }
  }

  function arm({ from, to, option, kind = 'boarding' }) {
    const report = (key, values) => setMessage({ key, values, kind });
    return change(kind, async () => {
      if (!supportsPush()) {
        const appleMobile =
          /iPhone|iPad|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        report(appleMobile ? 'reminderHomeScreen' : 'reminderUnavailable');
        return;
      }
      if (Notification.permission === 'denied') {
        report('reminderPermission');
        return;
      }
      if (!setup || setup.failed) {
        if (setup?.failed) {
          setSetup(null);
          setSetupAttempt((current) => current + 1);
        }
        report('reminderPreparing');
        return;
      }
      let subscription;
      let timer;
      try {
        // Subscribe directly in the click handler. The browser prompts if needed.
        const subscribe = setup.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: setup.key,
        });
        subscription =
          Notification.permission === 'granted'
            ? await Promise.race([
                subscribe,
                new Promise((_, reject) => {
                  timer = setTimeout(
                    () => reject(new Error('Push service timeout')),
                    12000,
                  );
                }),
              ])
            : await subscribe;
      } catch (error) {
        if (error.name === 'InvalidStateError') {
          // Recover a subscription made with keys from a previous demo database.
          const previous = await setup.pushManager.getSubscription();
          if (previous) {
            await previous.unsubscribe();
            report('reminderPushRetry');
            return;
          }
        }
        report(
          error.name === 'NotAllowedError'
            ? 'reminderPermission'
            : 'reminderPushError',
        );
        return;
      } finally {
        clearTimeout(timer);
      }
      const owner = readToken() || crypto.randomUUID();
      localStorage.setItem(tokenKey, owner);
      setToken(owner);
      const result = await request('', owner, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: from.id,
          to: to.id,
          busId: option.busId,
          tripId: option.tripId,
          subscription,
          kind,
        }),
      });
      if (result.status === 409) {
        report(
          kind === 'alighting'
            ? 'getOffAlertUnavailable'
            : 'reminderTripChanged',
        );
        return;
      }
      if (result.status === 503 && kind === 'alighting') {
        report('getOffAlertUnavailable');
        return;
      }
      if (!result.ok) throw new Error('Could not save reminder');
      const saved = await result.json();
      setReminders((current) => [
        saved,
        ...current.filter(({ id }) => id !== saved.id),
      ]);
      if (kind === 'boarding')
        report(saved.status === 'sent' ? 'reminderSent' : 'reminderSet', {
          stop: from.name,
        });
    });
  }

  function cancel(id) {
    return change('boarding', async () => {
      const result = await request('/' + id, token, { method: 'DELETE' });
      if (result.status === 409) {
        setReminders((current) =>
          current.map((item) =>
            item.id === id ? { ...item, status: 'sent' } : item,
          ),
        );
        setMessage({ key: 'reminderSent', kind: 'boarding' });
        return;
      }
      if (!result.ok) throw new Error('Could not cancel reminder');
      setReminders((current) => current.filter((item) => item.id !== id));
      setMessage({ key: 'reminderCancelled', kind: 'boarding' });
    });
  }

  function cancelTripReminder(kind, trip, onComplete) {
    return change(kind, async () => {
      const owner = readToken();
      if (owner) {
        const list = await request('', owner);
        if (!list.ok) throw new Error('Could not check trip reminders');
        const alert = (await list.json()).find(
          (item) =>
            item.kind === kind &&
            item.status === 'pending' &&
            item.busId === trip.busId &&
            item.tripId === trip.tripId &&
            item.from === trip.from &&
            item.to === trip.to,
        );
        if (alert) {
          const result = await request('/' + alert.id, owner, {
            method: 'DELETE',
          });
          if (!result.ok && result.status !== 409)
            throw new Error('Could not cancel trip reminder');
          setReminders((current) =>
            current.filter((item) => item.id !== alert.id),
          );
        }
      }
      onComplete();
    });
  }

  return { reminders, busy, message, arm, cancel, cancelTripReminder };
}
