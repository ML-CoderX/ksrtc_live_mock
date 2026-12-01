import { MapPin, WifiOff } from 'lucide-react';
import { useI18n } from '../i18n.js';

export default function EtaBlock({ snapshot, freshness }) {
  const { t, stopName } = useI18n();
  if (freshness.state === 'Stale')
    return (
      <div className="eta-block last-known">
        <span className="eta-last-heading">
          <WifiOff size={20} aria-hidden="true" />
          {t('lastKnownPosition')}
        </span>
        <span className="eta-destination">
          {stopName(snapshot.lastStop.name)}
        </span>
      </div>
    );
  if (!snapshot.etaRange)
    return (
      <div className="eta-block">
        <span className="eta-last-heading">
          {t(
            snapshot.status === 'WAITING_AT_TERMINAL'
              ? 'waitingAtTerminal'
              : 'estimateUnavailable',
          )}
        </span>
        <span className="eta-destination">
          {stopName(snapshot.nextStop.name)}
        </span>
      </div>
    );
  return (
    <div
      className="eta-block"
      aria-label={t('etaRangeLabel', {
        min: snapshot.etaRange.minMinutes,
        max: snapshot.etaRange.maxMinutes,
        stop: snapshot.nextStop.name,
      })}
    >
      <div className="eta-number">
        {snapshot.etaRange.minMinutes}-{snapshot.etaRange.maxMinutes}
        <span>{t('minutes')}</span>
      </div>
      <span className="eta-destination">
        <MapPin size={16} aria-hidden="true" />
        {t('etaTo', { stop: snapshot.nextStop.name })}
      </span>
    </div>
  );
}
