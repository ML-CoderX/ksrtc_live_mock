import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useI18n } from '../i18n.js';

export default function RouteMap({ coordinates, stops, bus, onPick, onLine }) {
  const { t, stopName } = useI18n();
  const host = useRef(null),
    layers = useRef(null),
    pick = useRef(null),
    fit = useRef(null),
    fallback = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fallback.current = onLine;
  }, [onLine]);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!coordinates?.length) return;
    const map = L.map(host.current, { scrollWheelZoom: false });
    const color = getComputedStyle(document.documentElement)
      .getPropertyValue('--red-600')
      .trim();
    const line = L.polyline(
      coordinates.map(([lng, lat]) => [lat, lng]),
      { color },
    ).addTo(map);
    fit.current = () => map.fitBounds(line.getBounds(), { padding: [10, 10] });
    fit.current();
    const tile = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    tile.once('tileerror', () => {
      setFailed(true);
      fallback.current?.();
    });
    map.on('click', (e) => pick.current?.([e.latlng.lng, e.latlng.lat]));
    layers.current = L.layerGroup().addTo(map);
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(host.current);
    return () => {
      resize.disconnect();
      map.remove();
      layers.current = null;
      fit.current = null;
    };
  }, [coordinates]);
  useEffect(() => {
    const group = layers.current;
    if (!group) return;
    group.clearLayers();
    const style = getComputedStyle(document.documentElement);
    const mark = (lat, lng, label, active) => {
      const text = document.createElement('span');
      text.textContent = label;
      L.circleMarker([lat, lng], {
        radius: active ? 9 : 4,
        color: style
          .getPropertyValue(active ? '--red-600' : '--slate-700')
          .trim(),
        fillOpacity: 1,
      })
        .bindTooltip(text)
        .addTo(group);
    };
    for (const s of stops) mark(s.lat, s.lng, stopName(s.name), false);
    if (bus) mark(bus.lat, bus.lng, bus.number, true);
  }, [coordinates, stops, bus, stopName]);
  return (
    <>
      <div className="route-map" ref={host} aria-label={t('mapReference')} />
      <button
        type="button"
        className="secondary-button"
        onClick={() => fit.current?.()}
      >
        {t('fitRoute')}
      </button>
      {failed && (
        <p>
          {t('tilesFailed')}{' '}
          {onLine && <button onClick={onLine}>{t('backToLine')}</button>}
        </p>
      )}
    </>
  );
}
