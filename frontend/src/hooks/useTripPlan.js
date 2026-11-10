import { useEffect, useState } from 'react';

export default function useTripPlan(from, to, active) {
  const key = from && to && from !== to ? from + ':' + to : null;
  const [response, setResponse] = useState(null);

  useEffect(() => {
    if (!key || !active) return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const query = new URLSearchParams({ from, to, limit: '3' });
        const result = await fetch('/api/plan?' + query, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(5000),
          ]),
        });
        const data = await result.json();
        if (controller.signal.aborted) return;
        setResponse((previous) => ({
          key,
          data: result.ok ? data : null,
          error: !result.ok,
          lastOptions: data.results?.length
            ? data.results
            : previous?.key === key
              ? previous.lastOptions
              : [],
        }));
      } catch {
        if (!controller.signal.aborted) {
          setResponse((previous) => ({
            key,
            data: null,
            error: true,
            lastOptions: previous?.key === key ? previous.lastOptions : [],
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
  }, [active, from, to, key]);

  return { key, response: response?.key === key ? response : null };
}
