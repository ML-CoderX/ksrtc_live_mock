import { useEffect, useState } from 'react';
import AdminControls, { Choice } from './AdminControls.jsx';
import AdminStops from './AdminStops.jsx';
import { useI18n } from '../i18n.js';

async function request(path, data, signal) {
  const response = await fetch('/api/admin/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      typeof result.error === 'string' ? result.error : 'apiError',
    );
  return result;
}
const columns = [
  'device',
  'number',
  'status',
  'speed',
  'age',
  'nearest',
  'delay',
  'reason',
];
export default function AdminDashboard({
  fleet,
  now,
  initialBusId,
  coordinates,
}) {
  const { t, stopName, incidentReason } = useI18n();
  const [state, setState] = useState(),
    [error, setError] = useState(''),
    [loadError, setLoadError] = useState(''),
    [busy, setBusy] = useState(false);
  const [id, setId] = useState(initialBusId),
    [filter, setFilter] = useState(''),
    [sort, setSort] = useState('number'),
    [desc, setDesc] = useState(false);
  const [key, setKey] = useState(''),
    [frozen, setFrozen] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        setState(await request('state', undefined, controller.signal));
        setLoadError('');
      } catch (e) {
        if (!controller.signal.aborted) setLoadError(e.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 1000);
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);
  async function command(action, data) {
    setBusy(true);
    setError('');
    try {
      await request(action, data);
      setState(await request('state'));
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function showKey(copy) {
    try {
      const value = (await request('key')).key;
      if (copy) await navigator.clipboard.writeText(value);
      else setKey(value);
    } catch (e) {
      setError(e.message);
    }
  }
  const buses = fleet?.buses ?? [],
    bus = buses.find((b) => b.busId === id) ?? buses[0];
  const rows = buses
    .map((b) => {
      const stops = fleet.stops[b.direction];
      const nearest = stops.reduce((a, s) =>
        Math.abs(a.distance_from_start_km - b.distanceAlongRouteKm) <=
        Math.abs(s.distance_from_start_km - b.distanceAlongRouteKm)
          ? a
          : s,
      );
      const age = Math.max(
        0,
        Math.floor((now - Date.parse(b.updatedAt)) / 1000),
      );
      return {
        id: b.busId,
        device: b.deviceId,
        number: b.number,
        status: t(
          age > 120
            ? 'offlineStatus'
            : b.incident
              ? 'delayed'
              : b.status === 'RUNNING'
                ? 'running'
                : 'waitingAtTerminal',
        ),
        speed: Math.round(b.speedKmh),
        age,
        nearest: stopName(nearest.name),
        delay: Math.round(b.delayMinutes),
        reason: incidentReason(b.incident?.reason) ?? '—',
      };
    })
    .filter((r) =>
      Object.values(r).some((v) =>
        String(v).toLowerCase().includes(filter.toLowerCase()),
      ),
    )
    .sort(
      (a, b) =>
        (typeof a[sort] === 'number'
          ? a[sort] - b[sort]
          : a[sort].localeCompare(b[sort])) * (desc ? -1 : 1),
    );
  const stops = fleet?.stops.SOUTHBOUND;
  return (
    <main className="passenger-shell admin-shell">
      <h1>{t('adminDashboard')}</h1>
      {(error || loadError) && (
        <p role="alert">
          {(error || loadError) === 'apiError'
            ? t('apiError')
            : error || loadError}
        </p>
      )}
      {(!bus || !state) && !loadError && <p>{t('adminLoading')}</p>}
      {bus && state && (
        <fieldset className="admin-grid" disabled={busy}>
          <legend className="sr-only">{t('adminDashboard')}</legend>
          <section>
            <h2>{t('providerTitle')}</h2>
            <p>
              {t(state.connected ? 'adminConnected' : 'adminDisconnected')} ·{' '}
              {state.adapter} · {state.mode}
            </p>
            <code>{state.baseUrl}</code>
            <p>
              {t('keyLabel')} <code>{key || '••••••••'}</code>
            </p>
            <div className="admin-actions">
              <button onClick={() => (key ? setKey('') : showKey(false))}>
                {t(key ? 'hideKey' : 'showKey')}
              </button>
              <button onClick={() => showKey(true)}>{t('copyKey')}</button>
              <button
                onClick={() =>
                  command('connection', { enabled: !state.enabled })
                }
              >
                {t(state.enabled ? 'disconnect' : 'reconnect')}
              </button>
            </div>
            <dl>
              {Object.entries({
                packetAge: Math.min(
                  ...buses.map((b) =>
                    Math.max(
                      0,
                      Math.floor((now - Date.parse(b.updatedAt)) / 1000),
                    ),
                  ),
                ),
                packetRate: state.rate,
                dropped: state.stats.dropped ?? 0,
                duplicates: state.metrics.duplicates,
                outOfOrder: state.metrics.outOfOrder,
              }).map(([label, value]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <Choice
              label="chooseBus"
              value={bus.busId}
              onChange={setId}
              items={buses.map((b) => [b.busId, b.number])}
            />
            <details>
              <summary>{t('rawPacket')}</summary>
              <pre>{JSON.stringify(bus.rawPacket, null, 2)}</pre>
            </details>
            <details>
              <summary>{t('packetLog')}</summary>
              <button onClick={() => setFrozen(frozen ? null : state.packets)}>
                {t(frozen ? 'resume' : 'pause')}
              </button>
              {(frozen ?? state.packets).map((p) => (
                <details key={p.deliverySeq}>
                  <summary>
                    {p.vehicleNo} · {p.ts}
                  </summary>
                  <pre>{JSON.stringify(p, null, 2)}</pre>
                </details>
              ))}
            </details>
          </section>
          <AdminControls
            state={state}
            bus={bus}
            stops={stops}
            command={command}
          />
          <AdminStops
            stops={stops}
            coordinates={coordinates}
            command={command}
          />
          <section className="admin-wide">
            <h2>{t('devices', { count: buses.length })}</h2>
            <label>
              {t('filter')}
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </label>
            <table>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c}
                      aria-sort={
                        sort === c
                          ? desc
                            ? 'descending'
                            : 'ascending'
                          : 'none'
                      }
                    >
                      <button
                        onClick={() => {
                          setDesc(sort === c ? !desc : false);
                          setSort(c);
                        }}
                      >
                        {t('col' + c)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    data-selected={r.id === bus.busId}
                    onClick={() => setId(r.id)}
                  >
                    {columns.map((c) => (
                      <td key={c} data-label={t('col' + c)}>
                        {c === 'number' ? (
                          <button
                            aria-pressed={r.id === bus.busId}
                            onClick={() => setId(r.id)}
                          >
                            {r.number}
                          </button>
                        ) : c === 'status' ? (
                          <span className="state-chip">{r[c]}</span>
                        ) : (
                          r[c]
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="admin-wide">
            <h2>{t('wholeRoute')}</h2>
            <ol className="overview-line">
              {stops.map((s, i) => (
                <li key={s.id}>
                  <strong>{stopName(s.name)}</strong>
                  <div className="admin-actions">
                    {buses
                      .filter((b) => {
                        const km =
                          b.direction === 'SOUTHBOUND'
                            ? b.distanceAlongRouteKm
                            : b.routeDistanceKm - b.distanceAlongRouteKm;
                        return (
                          km >= s.distance_from_start_km - 0.000001 &&
                          (!stops[i + 1] ||
                            km < stops[i + 1].distance_from_start_km - 0.000001)
                        );
                      })
                      .map((b) => (
                        <button
                          key={b.busId}
                          aria-pressed={b.busId === bus.busId}
                          onClick={() => setId(b.busId)}
                        >
                          {b.direction === 'SOUTHBOUND' ? '↓' : '↑'} {b.number}
                        </button>
                      ))}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </fieldset>
      )}
    </main>
  );
}
