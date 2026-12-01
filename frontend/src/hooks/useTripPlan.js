import { useEffect, useState } from 'react';

export default function useTripPlan(from, to, active, missed) {
  const key = from && to && from !== to ? from + ':' + to : null;
  const query = new URLSearchParams({ from, to, limit: '3' });
  if (missed?.key === key) {
    for (const tripId of missed.tripIds) query.append('excludeTrip', tripId);
  }
  const search = query.toString();
  const [response, setResponse] = useState(null);

  useEffect(() => {
    if (!key || !active) return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const result = await fetch('/api/plan?' + search, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(5000),
          ]),
        });
        const data = await result.json();
        if (controller.signal.aborted) return;
        setResponse((previous) => ({
          search,
          data: result.ok ? data : null,
          error: !result.ok,
          lastOptions: data.results?.length
            ? data.results
            : previous?.search === search
              ? previous.lastOptions
              : [],
        }));
      } catch {
        if (!controller.signal.aborted) {
          setResponse((previous) => ({
            search,
            data: null,
            error: true,
            lastOptions:
              previous?.search === search ? previous.lastOptions : [],
          }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 1200);
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, key, search]);

  return { key, response: response?.search === search ? response : null };
}
