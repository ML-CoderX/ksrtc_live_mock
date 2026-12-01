import { useI18n } from '../i18n.js';

export default function StopRow({
  stop,
  state,
  passed,
  times,
  freshness,
  distance,
  distanceTop,
  outsideJourney,
  journeyRole,
}) {
  const { t, passengerTime, stopName } = useI18n();
  const showEstimate =
    !passed &&
    freshness.state !== 'Stale' &&
    state !== 'notStopping' &&
    times &&
    (times.estimatedStart !== times.scheduled ||
      times.estimatedEnd !== times.scheduled);
  const estimateLabel = showEstimate
    ? t('estimatedAccessible', {
        start: passengerTime(times.estimatedStart),
        end: passengerTime(times.estimatedEnd),
      })
    : freshness.state === 'Stale' && !passed
      ? t('noEstimateAccessible')
      : '';
  return (
    <li
      className={`stop-row state-${state} ${passed ? 'is-passed' : ''} ${outsideJourney ? 'outside-journey' : ''}`}
      aria-current={state === 'next' ? 'step' : undefined}
      aria-label={t('stopAccessible', {
        stop: stop.name,
        state: journeyRole ? t(state) + '. ' + t(journeyRole) : t(state),
        scheduled: passengerTime(times?.scheduled),
        estimate: estimateLabel,
      })}
    >
      <div className="stop-times">
        <time>{passengerTime(times?.scheduled)}</time>
        {showEstimate && (
          <span className="stop-estimate">
            <span>{t('estimateShort')}</span>
            <span>{passengerTime(times.estimatedStart, false)}-</span>
            <span>{passengerTime(times.estimatedEnd)}</span>
          </span>
        )}
        {freshness.state === 'Stale' && !passed && (
          <span className="stop-estimate-unavailable">{t('dash')}</span>
        )}
      </div>
      <span className="stop-dot" aria-hidden="true">
        <span className="next-ring" />
      </span>
      <div className="stop-copy">
        <h3 title={stopName(stop.name)}>
          {stopName(stop.displayName || stop.name)}
        </h3>
        <span className={`state-chip chip-${state}`}>{t(state)}</span>
        {journeyRole && (
          <span className="journey-stop-label">{t(journeyRole)}</span>
        )}
      </div>
      {distance !== null && (
        <span
          className="segment-distance"
          style={{ top: distanceTop }}
          aria-label={t('legDistanceLabel', { distance: distance.toFixed(1) })}
        >
          {t('legDistance', { distance: distance.toFixed(1) })}
        </span>
      )}
    </li>
  );
}
