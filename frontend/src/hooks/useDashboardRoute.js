import { useEffect, useState } from 'react';

const storageKey = 'karavali.dashboard';

function routeFromHash() {
  if (window.location.hash === '#/admin') return 'admin';
  if (window.location.hash === '#/user') return 'user';
  return null;
}

function initialRoute() {
  const explicitRoute = routeFromHash();
  if (explicitRoute) return explicitRoute;
  try {
    return window.localStorage.getItem(storageKey) === 'admin'
      ? 'admin'
      : 'user';
  } catch {
    return 'user';
  }
}

export default function useDashboardRoute() {
  const [dashboard, setDashboard] = useState(initialRoute);

  useEffect(() => {
    function syncRoute() {
      const next = initialRoute();
      if (!routeFromHash()) {
        window.history.replaceState(null, '', '#/' + next);
      }
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // Hash navigation still works when browser storage is unavailable.
      }
      setDashboard(next);
    }

    window.addEventListener('hashchange', syncRoute);
    syncRoute();
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  return dashboard;
}
