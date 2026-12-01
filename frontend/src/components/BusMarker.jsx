import { Bus } from 'lucide-react';
import { useI18n } from '../i18n.js';
import { STOP_PITCH } from '../lib/journey.js';

export default function BusMarker({
  bus,
  snapshot,
  projection,
  freshness,
  markerRef,
}) {
  const { t } = useI18n();
  if (!projection) return null;
  const stale = freshness.state === 'Stale';
  const localY = projection.markerY - 18 - projection.lastIndex * STOP_PITCH;
  // Reserve the gap between stop descriptions for the two-line bus label.
  // The icon retains its exact source-derived position on the rail.
  const labelTop = Math.max(112, Math.min(132, localY)) - localY;
  return (
    <div
      ref={markerRef}
      className={`bus-marker-position ${stale ? 'is-stale' : ''}`}
      style={{ transform: `translateY(${projection.markerY - 18}px)` }}
      role="img"
      aria-label={t('busPosition', {
        bus: bus.number,
        percent: Math.round(snapshot.position.progressPercent),
        last: snapshot.lastStop.name,
        next: snapshot.nextStop.name,
      })}
    >
      <span className="bus-marker ksrtc">
        <Bus size={24} strokeWidth={2} aria-hidden="true" />
      </span>
      <span className="bus-marker-label" style={{ top: labelTop }}>
        <strong className="bus-number">{bus.number}</strong>
        <span>{t('speedLabel', { speed: snapshot.speedKmh })}</span>
      </span>
    </div>
  );
}
