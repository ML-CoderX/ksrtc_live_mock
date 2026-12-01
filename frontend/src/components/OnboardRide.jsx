import { useI18n } from '../i18n.js';

export default function OnboardRide({
  ride,
  progress,
  alert,
  message,
  busy,
  onEnable,
  onEnd,
}) {
  const { t } = useI18n();
  const finished = progress.state === 'arrived' || progress.state === 'ended';
  const riding = progress.state === 'riding';
  const stop =
    progress.destination?.displayName ||
    progress.destination?.name ||
    ride.toName;
  return (
    <section className="onboard-ride" aria-labelledby="onboard-heading">
      <h2 id="onboard-heading">
        {t(finished ? 'onboardFinished' : 'onboardHeading', {
          number: ride.number,
        })}
      </h2>
      <p>
        {finished
          ? t(
              progress.state === 'arrived'
                ? 'onboardArrived'
                : 'onboardTripEnded',
              { stop },
            )
          : t('onboardDestination', { stop })}
      </p>
      {!finished && (
        <>
          <p>
            {riding
              ? t(
                  progress.remaining === 1 ? 'onboardOneStop' : 'onboardStops',
                  {
                    count: progress.remaining,
                    stop: progress.next.displayName || progress.next.name,
                  },
                )
              : t('onboardWaiting')}
          </p>
          {alert && (
            <p className="reminder-note">{t(`getOffAlert_${alert.status}`)}</p>
          )}
        </>
      )}
      {message?.kind === 'alighting' && (
        <p className="reminder-note" role="status">
          {t(message.key, message.values)}
        </p>
      )}
      <div className="onboard-actions">
        {riding && !['pending', 'sent'].includes(alert?.status) && (
          <button
            type="button"
            className="secondary-button"
            onClick={onEnable}
            disabled={busy}
          >
            {t('getOffAlertEnable')}
          </button>
        )}
        <button
          type="button"
          className="secondary-button"
          onClick={onEnd}
          disabled={busy}
        >
          {t(finished ? 'onboardDone' : 'onboardEnd')}
        </button>
      </div>
    </section>
  );
}
