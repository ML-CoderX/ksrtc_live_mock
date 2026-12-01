import { useMemo, useState } from 'react';
import RouteMap from './RouteMap.jsx';
import {
  prepareGeometry,
  projectPoint,
} from '../../../backend/src/simulation/geometry.js';
import { useI18n } from '../i18n.js';

export default function AdminStops({ stops, coordinates, command }) {
  const { t, stopName } = useI18n();
  const [name, setName] = useState(''),
    [index, setIndex] = useState(0),
    [offset, setOffset] = useState('1'),
    [service, setService] = useState('both');
  const length = stops.at(-1).distance_from_start_km;
  const shape = useMemo(
    () =>
      coordinates.length
        ? prepareGeometry({ type: 'LineString', coordinates }, length)
        : null,
    [coordinates, length],
  );
  const start = Math.min(index, stops.length - 2);
  const km = stops[start].distance_from_start_km + Number(offset);
  const valid =
    offset !== '' &&
    km >= stops[start].distance_from_start_km + 0.3 &&
    km <= stops[start + 1].distance_from_start_km - 0.3;
  function pick(point) {
    if (!shape) return;
    const distance = projectPoint(shape, point).distanceKm;
    const next = stops.findIndex((s) => s.distance_from_start_km > distance);
    const idx = next < 0 ? stops.length - 2 : Math.max(0, next - 1);
    setIndex(idx);
    setOffset((distance - stops[idx].distance_from_start_km).toFixed(4));
  }
  return (
    <section>
      <h2>{t('extraStop')}</h2>
      <RouteMap coordinates={coordinates} stops={stops} onPick={pick} />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await command('add-stop', {
              name,
              distanceKm: km,
              services: service === 'both' ? ['FAST', 'ORDINARY'] : [service],
            })
          )
            setName('');
        }}
      >
        <label>
          {t('stopName')}
          <input
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          {t('between')}
          <select
            value={start}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {stops.slice(0, -1).map((s, i) => (
              <option key={s.id} value={i}>
                {stopName(s.name)} → {stopName(stops[i + 1].name)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('offset')}
          <input
            type="number"
            required
            step="any"
            value={offset}
            onChange={(e) => setOffset(e.target.value)}
          />
        </label>
        <label>
          {t('service')}
          <select value={service} onChange={(e) => setService(e.target.value)}>
            {['both', 'FAST', 'ORDINARY'].map((k) => (
              <option key={k} value={k}>
                {t(
                  k === 'both'
                    ? 'bothServices'
                    : k === 'FAST'
                      ? 'fast'
                      : 'ordinary',
                )}
              </option>
            ))}
          </select>
        </label>
        <p>
          {t('legDistance', { distance: km.toFixed(3) })} ·{' '}
          {valid
            ? stopName(stops[start].name) +
              ' → ' +
              stopName(stops[start + 1].name)
            : t('stopSpacing')}
        </p>
        <button disabled={!valid}>{t('saveStop')}</button>
      </form>
      {stops
        .filter((s) => s.is_custom)
        .map((s) => (
          <div key={s.id}>
            {stopName(s.name)} · {t('custom')}{' '}
            <button onClick={() => command('delete-stop', { id: s.id })}>
              {t('remove')}
            </button>
          </div>
        ))}
      <button
        disabled={!stops.some((s) => s.is_custom)}
        onClick={() => {
          if (window.confirm(t('confirmReset'))) command('reset-stops');
        }}
      >
        {t('resetStops')}
      </button>
    </section>
  );
}
