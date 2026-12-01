import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  LocateFixed,
  MapPin,
  Circle,
} from 'lucide-react';
import CorridorDiagram from './CorridorDiagram.jsx';
import FreshnessChip from './FreshnessChip.jsx';
import { getFreshness } from '../lib/journey.js';
import { useI18n } from '../i18n.js';

const indiaClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function nearestStop(stops, { latitude, longitude }) {
  const radians = (value) => (value * Math.PI) / 180;
  const distance = (stop) =>
    Math.sin(radians(stop.lat - latitude) / 2) ** 2 +
    Math.cos(radians(latitude)) *
      Math.cos(radians(stop.lat)) *
      Math.sin(radians(stop.lng - longitude) / 2) ** 2;
  return stops
    .filter((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng))
    .reduce(
      (nearest, stop) =>
        !nearest || distance(stop) < distance(nearest) ? stop : nearest,
      null,
    );
}

export default function TripPlanner({
  stops,
  fields,
  onChange,
  plan,
  selected,
  onSelect,
  now,
  connected,
  reminderActions,
  missedBus,
  missedTripIds,
  onMissedBus,
}) {
  const { passengerTime, passengerTimeRange, t, stopName } = useI18n();
  const { reminders, message, busy, arm, cancel } = reminderActions;
  const { key, response } = plan;
  const boarding = reminders.filter(
    (item) =>
      item.kind !== 'alighting' &&
      !(
        missedTripIds.includes(item.tripId) && key === item.from + ':' + item.to
      ),
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const locationRequest = useRef(0);
  const locationAttempted = useRef(false);
  const canLocate =
    navigator.geolocation &&
    stops.some(
      (stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng),
    );
  const results = response?.data?.results ?? [];
  const canRemind = results.some((option) => option.tripId);
  const pending = boarding.filter(({ status }) => status === 'pending');
  const recent = boarding.find(({ status }) => status !== 'pending');
  const same = Boolean(
    fields.from &&
    fields.from.trim().toLowerCase() === fields.to.trim().toLowerCase(),
  );
  const invalid = ['from', 'to'].some(
    (field) =>
      fields[field].trim() &&
      !stops.some(
        (stop) =>
          stop.name.toLowerCase() === fields[field].trim().toLowerCase(),
      ),
  );

  function locate() {
    locationAttempted.current = true;
    if (!canLocate) {
      setLocationError(true);
      return;
    }
    const request = ++locationRequest.current;
    setLocationError(false);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== locationRequest.current) return;
        const stop = nearestStop(stops, coords);
        if (stop) onChange((current) => ({ ...current, from: stop.name }));
        setLocationError(!stop);
        setLocating(false);
      },
      () => {
        if (request !== locationRequest.current) return;
        setLocationError(true);
        setLocating(false);
      },
      { timeout: 10000 },
    );
  }

  function changeOrigin(nextFields) {
    // A late location response must not replace a manually chosen origin.
    locationRequest.current++;
    setLocating(false);
    setLocationError(false);
    onChange(nextFields);
  }

  function changeStop(field, input) {
    const value =
      stops.find((stop) => stopName(stop.name) === input)?.name ?? input;
    const nextFields = { ...fields, [field]: value };
    if (field === 'from') {
      changeOrigin(nextFields);
      return;
    }
    onChange(nextFields);
    if (
      !fields.from.trim() &&
      !locationAttempted.current &&
      stops.some(
        (stop) => stop.name.toLowerCase() === value.trim().toLowerCase(),
      )
    ) {
      locate();
    }
  }

  return (
    <section className="trip-planner" aria-labelledby="planner-heading">
      <div className="planner-top">
        <div className="planner-search">
          <h1 id="planner-heading">{t('plannerHeading')}</h1>
          {canLocate && !fields.from.trim() && (
            <p className="planner-origin-hint">{t('plannerOriginHint')}</p>
          )}
          <div className="planner-fields">
            {['to', 'from'].map((field) => (
              <div className={`planner-field planner-${field}`} key={field}>
                <label htmlFor={`planner-${field}`}>
                  {field === 'to' ? (
                    <MapPin size={16} aria-hidden="true" />
                  ) : (
                    <Circle size={14} aria-hidden="true" />
                  )}
                  {t(`planner${field}`)}
                </label>
                <input
                  id={`planner-${field}`}
                  list="planner-stops"
                  autoComplete="off"
                  disabled={!stops.length}
                  placeholder={t('chooseStop')}
                  value={stopName(fields[field])}
                  onChange={(event) => changeStop(field, event.target.value)}
                />
              </div>
            ))}
            <datalist id="planner-stops">
              {stops.map((stop) => (
                <option key={stop.id} value={stopName(stop.name)} />
              ))}
            </datalist>
            <button
              type="button"
              className="secondary-button planner-swap"
              aria-label={t('swapStops')}
              onClick={() => changeOrigin({ from: fields.to, to: fields.from })}
              disabled={!fields.from && !fields.to}
            >
              <ArrowLeftRight size={20} aria-hidden="true" />
            </button>
          </div>
          {canLocate && (
            <button
              className="ghost-button planner-locate"
              onClick={locate}
              disabled={locating}
            >
              <LocateFixed size={18} aria-hidden="true" />
              {t(locating ? 'locating' : 'useLocation')}
            </button>
          )}
          {locating && (
            <span className="sr-only" role="status">
              {t('locating')}
            </span>
          )}
          {locationError && <p role="status">{t('locationUnavailable')}</p>}
        </div>
        <CorridorDiagram stops={stops} fields={fields} />
      </div>
      {same ? (
        <p role="status">{t('sameStops')}</p>
      ) : invalid && fields.from && fields.to ? (
        <p>{t('chooseKnownStops')}</p>
      ) : key && !response ? (
        <p>{t('findingBuses')}</p>
      ) : response?.error ? (
        <p role="status">{t('plannerError')}</p>
      ) : response?.data && results.length === 0 ? (
        <p role="status">
          {t(missedTripIds.length ? 'noReplacementBus' : 'noPlannedBuses')}
        </p>
      ) : missedTripIds.length > 0 && results.length > 0 ? (
        <p className="reminder-note" role="status">
          {t('replacementBus', { number: results[0].number })}
        </p>
      ) : null}
      {(results.length > 0 || missedBus?.tripId) && (
        <div className="results-toolbar">
          <h2 className="results-heading">{t('tripOptions')}</h2>
          {missedBus?.tripId && (
            <div className="missed-bus-action">
              <button
                type="button"
                className="secondary-button"
                onClick={onMissedBus}
                disabled={busy}
              >
                {t('missedBus')}
              </button>
              {missedBus.number && (
                <span className="reminder-note">
                  {t('missedBusNumber', { number: missedBus.number })}
                </span>
              )}
            </div>
          )}
        </div>
      )}
      {results.length > 0 && (
        <ol className="planner-results" aria-label={t('tripOptions')}>
          {results.map((option, index) => {
            const freshness = getFreshness(option.updatedAt, now);
            const stale = freshness.state === 'Stale';
            const departure = Date.parse(option.departureAt);
            return (
              <li key={option.busId}>
                <button
                  className="trip-option"
                  aria-pressed={selected === option.busId}
                  onClick={() => onSelect(option)}
                >
                  <span className="trip-option-heading">
                    <strong className="bus-number">{option.number}</strong>
                    <span className="service-chip">
                      {t(
                        option.serviceType === 'FAST'
                          ? 'serviceFast'
                          : 'serviceOrdinary',
                      )}
                    </span>
                    <span
                      className={
                        index === 0
                          ? 'state-chip chip-next'
                          : 'trip-alternative'
                      }
                    >
                      {t(index === 0 ? 'bestOption' : 'alternative')}
                    </span>
                  </span>
                  <span className="trip-estimates">
                    {!stale && (
                      <>
                        {option.state === 'AT_STOP' ? (
                          <strong>{t('atStopNow')}</strong>
                        ) : (
                          <span className="pickup-estimate">
                            <strong>{t('pickupMinutes', option.pickup)}</strong>
                            <span>
                              {t('pickupAt', {
                                stop: response.data.from.name,
                              })}
                            </span>
                          </span>
                        )}
                        <span>
                          {t('dropoffRange', {
                            stop: response.data.to.name,
                            time: passengerTimeRange(
                              option.arrival.estimatedStart,
                              option.arrival.estimatedEnd,
                            ),
                          })}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="trip-option-meta">
                    {option.state === 'WAITING' &&
                    !stale &&
                    Number.isFinite(departure) ? (
                      <span>
                        {t('waitingDeparture', {
                          time: passengerTime(indiaClock.format(departure)),
                        })}
                      </span>
                    ) : (
                      !stale &&
                      option.state === 'ON_WAY' && <span>{t('onTheWay')}</span>
                    )}
                    <FreshnessChip freshness={freshness} />
                    {option.incident && (
                      <span className="freshness-chip delayed">
                        {t('incidentDelay', {
                          reason: option.incident.reason,
                        })}
                      </span>
                    )}
                  </span>
                </button>
                {option.tripId && (
                  <button
                    type="button"
                    className="ghost-button planner-reminder"
                    aria-describedby="planner-reminder-clock"
                    aria-label={t('reminderForBus', {
                      number: option.number,
                    })}
                    disabled={
                      busy ||
                      stale ||
                      !connected ||
                      boarding.some(
                        (item) =>
                          item.tripId === option.tripId &&
                          item.from === response.data.from.id &&
                          item.to === response.data.to.id &&
                          ['pending', 'sent'].includes(item.status),
                      )
                    }
                    onClick={() =>
                      arm({
                        from: response.data.from,
                        to: response.data.to,
                        option,
                      })
                    }
                  >
                    <Bell size={18} aria-hidden="true" />
                    {t('reminderButton')}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {canRemind && (
        <p className="reminder-note" id="planner-reminder-clock">
          {t('reminderClock')}
        </p>
      )}
      {message?.kind === 'boarding' && (
        <p className="reminder-note" role="status">
          {t(message.key, message.values)}
        </p>
      )}
      {(pending.length > 0 || recent) && (
        <section
          className="boarding-reminders"
          aria-labelledby="boarding-reminders-heading"
        >
          <h2 id="boarding-reminders-heading">{t('boardingReminders')}</h2>
          <ul>
            {[...pending, ...(recent ? [recent] : [])].map((reminder) => (
              <li key={reminder.id}>
                <p>
                  <strong>{t('reminderJourney', reminder)}</strong>
                  <span className="reminder-note">
                    {t(`reminderState_${reminder.status}`, reminder)}
                  </span>
                </p>
                {reminder.status === 'pending' && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => cancel(reminder.id)}
                    disabled={busy}
                    aria-label={t('reminderCancelBus', reminder)}
                  >
                    {t('reminderCancel')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
