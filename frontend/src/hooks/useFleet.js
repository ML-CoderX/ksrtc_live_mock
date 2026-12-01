import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

// Fetch a snapshot before subscribing. Retain last known positions offline.
export default function useFleet() {
  const [fleet, setFleet] = useState(null);
  const [error, setError] = useState(false);
  const [connected, setConnected] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const controller = new AbortController();
    let socket;
    let disposed = false;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    async function start() {
      try {
        const response = await fetch('/api/fleet', {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Fleet unavailable');
        const snapshot = await response.json();
        if (!Array.isArray(snapshot.buses) || !snapshot.stops)
          throw new Error(
            'Restart the backend: fleet snapshot is missing route metadata.',
          );
        if (disposed) return;
        setFleet(snapshot);
        setError(false);
        socket = io({ autoConnect: false });
        socket.on('connect', () => setConnected(true));
        socket.on('disconnect', () => setConnected(false));
        socket.on('connect_error', () => setConnected(false));
        socket.on('route:snapshot', (value) => setFleet(value));
        socket.on('bus:update', (bus) =>
          setFleet(
            (current) =>
              current && {
                ...current,
                buses: current.buses.map((item) =>
                  item.busId === bus.busId ? bus : item,
                ),
              },
          ),
        );
        socket.on('fleet:summary', (summary) =>
          setFleet(
            (current) =>
              current && {
                ...current,
                summary,
                simulatedAt: summary.simulatedAt,
                speedMultiplier:
                  summary.speedMultiplier ?? current.speedMultiplier,
              },
          ),
        );
        socket.connect();
      } catch (cause) {
        if (!disposed && cause.name !== 'AbortError') setError(true);
      }
    }
    start();
    return () => {
      disposed = true;
      controller.abort();
      socket?.disconnect();
      clearInterval(clock);
    };
  }, [attempt]);
  return {
    fleet,
    error,
    connected,
    now,
    retry: () => setAttempt((value) => value + 1),
  };
}
