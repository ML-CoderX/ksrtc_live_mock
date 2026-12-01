import { useEffect, useRef, useState } from 'react';
import RouteMap from './components/RouteMap.jsx';
import { Info } from 'lucide-react';
import SimBanner from './components/SimBanner.jsx';
import Header, { PassengerTabs } from './components/Header.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import DirectionControl from './components/DirectionControl.jsx';
import BusSelector from './components/BusSelector.jsx';
import RouteLine from './components/RouteLine.jsx';
import BusPanel from './components/BusPanel.jsx';
import TripPlanner from './components/TripPlanner.jsx';
import OnboardRide from './components/OnboardRide.jsx';
import useBoardingReminders from './hooks/useBoardingReminders.js';
import useFleet from './hooks/useFleet.js';
import useDashboardRoute from './hooks/useDashboardRoute.js';
import useTripPlan from './hooks/useTripPlan.js';
import { fleetBuses, lineSnapshot } from './lib/liveFleet.js';
import { getFreshness } from './lib/journey.js';
import {
  LanguageContext,
  preferenceKey,
  readLanguage,
  useI18n,
} from './i18n.js';
import { rideProgress } from '../../shared/ride.js';

const rideKey = 'karavali.onboard-ride';

function readRide() {
  try {
    const ride = JSON.parse(localStorage.getItem(rideKey));
    return ride?.from && ride.to && ride.busId && ride.tripId ? ride : null;
  } catch {
    return null;
  }
}

function trackedProgress(fleet, currentBus, ride, connected, now) {
  if (
    !connected ||
    !currentBus ||
    getFreshness(currentBus.updatedAt, now).state !== 'Fresh'
  )
    return { state: 'waiting' };
  if (currentBus.tripId !== ride.tripId) return { state: 'ended' };
  const progress = rideProgress(
    fleet.stops[currentBus.direction] ?? [],
    currentBus,
    ride,
  );
  return progress.state === 'unavailable' ? { state: 'ended' } : progress;
}

export default function App() {
  const [language, setLanguage] = useState(readLanguage);
  const preferenceWrite = useRef(Promise.resolve());
  useEffect(() => {
    document.documentElement.lang = language;
    // The push worker can read this preference even when the dashboard is closed.
    preferenceWrite.current = preferenceWrite.current
      .then(async () => {
        if (!window.caches) return;
        const cache = await caches.open('karavali-preferences');
        await cache.put('/language', new Response(language));
      })
      .catch(() => {});
  }, [language]);
  useEffect(() => {
    const sync = (event) => {
      if (event.key === preferenceKey || event.key === null)
        setLanguage(readLanguage());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function chooseLanguage(next) {
    try {
      localStorage.setItem(preferenceKey, next);
    } catch {
      /* Keep the choice in this tab. */
    }
    setLanguage(next);
  }
  return (
    <LanguageContext.Provider value={language}>
      <Dashboard onLanguageChange={chooseLanguage} />
    </LanguageContext.Provider>
  );
}

function Dashboard({ onLanguageChange }) {
  const { t, language } = useI18n();
  const { fleet, error, connected, now, retry } = useFleet();
  const dashboard = useDashboardRoute();
  const reminderActions = useBoardingReminders(dashboard === 'user');
  const [ride, setRide] = useState(readRide);
  useEffect(() => {
    function syncRide(event) {
      if (event.key === rideKey) setRide(readRide());
    }
    window.addEventListener('storage', syncRide);
    return () => window.removeEventListener('storage', syncRide);
  }, []);

  function saveRide(next) {
    setRide(next);
    try {
      if (next) localStorage.setItem(rideKey, JSON.stringify(next));
      else localStorage.removeItem(rideKey);
    } catch {
      // Tracking remains available in this tab when storage is blocked.
    }
  }
  const [coordinates, setCoordinates] = useState([]);
  const ready = Boolean(fleet);
  useEffect(() => {
    if (ready && !coordinates.length)
      fetch('/api/geometry')
        .then((r) => r.json())
        .then((points) => {
          if (Array.isArray(points)) setCoordinates(points);
        })
        .catch(() => {});
  }, [ready, coordinates.length]);
  const [direction, setDirection] = useState('SOUTHBOUND');
  const [busId, setBusId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState('line');
  const [tileFailure, setTileFailure] = useState(false);
  const [editedFields, setEditedFields] = useState(null);
  const [reminderLink] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const from = params.get('from');
    const to = params.get('to');
    const busId = params.get('busId');
    const tripId = params.get('tripId');
    return from && to && busId && tripId ? { from, to, busId, tripId } : null;
  });
  const [preferred, setPreferred] = useState(null);
  const [missed, setMissed] = useState(null);
  const plannerStops = fleet?.stops?.SOUTHBOUND ?? [];
  const link = editedFields === null ? reminderLink : null;
  const fieldTrip = ride ?? link;
  const fields = (!ride && editedFields) || {
    from:
      plannerStops.find((stop) => stop.id === fieldTrip?.from)?.name ??
      ride?.fromName ??
      '',
    to:
      plannerStops.find((stop) => stop.id === fieldTrip?.to)?.name ??
      ride?.toName ??
      '',
  };
  const findStop = (value) =>
    plannerStops.find(
      (stop) => stop.name.toLowerCase() === value.trim().toLowerCase(),
    );
  const from = ride
    ? plannerStops.find((stop) => stop.id === ride.from)
    : findStop(fields.from);
  const to = ride
    ? plannerStops.find((stop) => stop.id === ride.to)
    : findStop(fields.to);
  const plan = useTripPlan(
    from?.id,
    to?.id,
    dashboard === 'user' && !ride,
    missed,
  );
  const { key, response } = plan;
  const missedTripIds = missed?.key === key ? missed.tripIds : [];
  const options = response?.data?.results ?? [];
  const preferredId = preferred?.key === key ? preferred.busId : null;
  const option =
    options.find((item) => item.busId === preferredId) ?? options[0];
  const lastOption =
    response?.lastOptions.find((item) => item.busId === preferredId) ??
    response?.lastOptions[0];
  const journeyDirection =
    from && to && (from.sequence < to.sequence ? 'SOUTHBOUND' : 'NORTHBOUND');
  const preferredBus =
    preferredId &&
    fleet?.buses.find(
      (item) =>
        item.busId === preferredId &&
        item.tripId === preferred.tripId &&
        item.direction === journeyDirection,
    );
  const lastBus =
    lastOption &&
    fleet?.buses.find(
      (item) =>
        item.busId === lastOption.busId &&
        item.direction === journeyDirection &&
        getFreshness(item.updatedAt, now).state === 'Stale',
    );
  const journeyBus =
    option &&
    fleet?.buses.find(
      (item) =>
        item.busId === option.busId &&
        item.tripId === option.tripId &&
        item.direction === journeyDirection,
    );
  const followsNotification =
    link && !preferredId && !missedTripIds.includes(link.tripId);
  const linkedBus =
    followsNotification &&
    fleet?.buses.find(
      (item) =>
        item.busId === link.busId &&
        item.tripId === link.tripId &&
        item.direction === journeyDirection,
    );
  const journey = key ? { from, to } : null;
  const pickupReminder =
    journey &&
    reminderActions.reminders.find(
      (item) =>
        item.kind === 'boarding' &&
        ['pending', 'sent', 'expired'].includes(item.status) &&
        item.from === from.id &&
        item.to === to.id &&
        !missedTripIds.includes(item.tripId),
    );
  const missedBus =
    journey &&
    (followsNotification
      ? {
          ...link,
          number:
            linkedBus?.number ??
            (pickupReminder?.tripId === link.tripId
              ? pickupReminder.number
              : null),
        }
      : preferredId
        ? preferred
        : (pickupReminder ?? option ?? lastOption));
  const selectedBus = followsNotification ? linkedBus : preferredBus;
  const selectedProgress =
    selectedBus &&
    journey &&
    rideProgress(fleet.stops[journeyDirection] ?? [], selectedBus, {
      from: from.id,
      to: to.id,
    });
  const canTrackSelected = ['approaching', 'riding'].includes(
    selectedProgress?.state,
  );
  const knownRideBus =
    ride && fleet?.buses.find((item) => item.busId === ride.busId);
  const trackedBus =
    knownRideBus?.tripId === ride?.tripId ? knownRideBus : null;
  const rideStatus =
    ride && trackedProgress(fleet, knownRideBus, ride, connected, now);
  const finishedRide = ['arrived', 'ended'].includes(rideStatus?.state);
  const getOffAlert =
    ride &&
    reminderActions.reminders.find(
      (alert) =>
        alert.kind === 'alighting' &&
        alert.busId === ride.busId &&
        alert.tripId === ride.tripId &&
        alert.from === ride.from &&
        alert.to === ride.to,
    );
  const buses = fleet ? fleetBuses(fleet, direction, filter, now) : [];
  // Pick one moving bus when data first arrives; retain that identity through
  // its turnaround rather than silently choosing a different running bus.
  if (busId === null && buses.length > 0)
    setBusId(
      (buses.find((item) => item.status === 'RUNNING') ?? buses[0]).busId,
    );
  let bus;
  if (ride) bus = finishedRide ? null : trackedBus;
  else if (key) {
    bus = followsNotification
      ? linkedBus
      : canTrackSelected
        ? preferredBus
        : (journeyBus ?? lastBus);
  } else bus = buses.find((item) => item.busId === busId) ?? buses[0];
  const snapshot = bus ? lineSnapshot(bus) : null;
  const stops = fleet?.stops?.[bus?.direction ?? direction] ?? [];
  const freshness = bus ? getFreshness(bus.updatedAt, now) : null;
  const offlineCount = fleet?.buses.filter(
    (item) => getFreshness(item.updatedAt, now).ageSeconds > 120,
  ).length;

  function enableGetOffAlert(option) {
    reminderActions.arm({ from, to, option, kind: 'alighting' });
  }

  function startRide() {
    saveRide({
      from: from.id,
      to: to.id,
      fromName: from.name,
      toName: to.displayName || to.name,
      busId: selectedBus.busId,
      tripId: selectedBus.tripId,
      number: selectedBus.number,
    });
    setView('line');
    enableGetOffAlert(selectedBus);
  }

  function closeRide() {
    function finish() {
      saveRide(null);
      setEditedFields(fields);
      setPreferred(null);
    }
    if (finishedRide) finish();
    else reminderActions.cancelTripReminder('alighting', ride, finish);
  }

  function recoverMissedBus() {
    const { busId, tripId } = missedBus;
    reminderActions.cancelTripReminder(
      'boarding',
      { busId, tripId, from: from.id, to: to.id },
      () => {
        setMissed((current) => ({
          key,
          tripIds:
            current?.key === key ? [...current.tripIds, tripId] : [tripId],
        }));
        setPreferred((current) =>
          current?.key === key && current.tripId === tripId ? null : current,
        );
        setView('line');
      },
    );
  }
  return (
    <div className="karavali-app">
      <SimBanner />
      <Header
        dashboard={dashboard}
        fleet={fleet}
        language={language}
        onLanguageChange={onLanguageChange}
      />
      {language === 'kn' && (
        <p className="translation-notice draft-notice">
          {t('translationPending')}
        </p>
      )}
      {dashboard === 'admin' && (
        <AdminDashboard
          fleet={fleet}
          now={now}
          initialBusId={bus?.busId}
          coordinates={coordinates}
          connected={connected}
          error={error}
          retry={retry}
        />
      )}
      <main className="passenger-shell" hidden={dashboard !== 'user'}>
        {!ride && (
          <TripPlanner
            stops={plannerStops}
            fields={fields}
            onChange={(change) =>
              setEditedFields((current) =>
                typeof change === 'function'
                  ? change(current ?? fields)
                  : change,
              )
            }
            plan={plan}
            selected={bus?.busId}
            onSelect={(option) => {
              setPreferred({
                key,
                busId: option.busId,
                tripId: option.tripId,
                number: option.number,
              });
              setView('line');
            }}
            now={now}
            connected={connected}
            reminderActions={reminderActions}
            missedBus={missedBus}
            missedTripIds={missedTripIds}
            onMissedBus={recoverMissedBus}
          />
        )}
        {ride ? (
          <OnboardRide
            ride={ride}
            progress={rideStatus}
            alert={getOffAlert}
            message={reminderActions.message}
            busy={reminderActions.busy}
            onEnable={() => enableGetOffAlert(trackedBus)}
            onEnd={closeRide}
          />
        ) : (
          canTrackSelected && (
            <div className="onboard-ride">
              <p>
                {t('onboardPrompt', {
                  number: selectedBus.number,
                  stop: from.displayName || from.name,
                })}
              </p>
              <button
                type="button"
                className="secondary-button"
                disabled={
                  selectedProgress.state !== 'riding' ||
                  !connected ||
                  getFreshness(selectedBus.updatedAt, now).state !== 'Fresh' ||
                  reminderActions.busy
                }
                onClick={startRide}
              >
                {t('onboardStart')}
              </button>
            </div>
          )
        )}
        {!ride && followsNotification && fleet && !linkedBus && (
          <p className="route-notice">{t('reminderTripChanged')}</p>
        )}
        {!finishedRide && (
          <div className="tracker-toolbar">
            <div className="tracker-view">
              <h2>{t('busTracker')}</h2>
              <PassengerTabs
                view={view}
                onViewChange={(next) => {
                  setTileFailure(false);
                  setView(next);
                }}
              />
            </div>
            {fleet && (
              <div
                className="fleet-strip"
                role="group"
                aria-label={t(key ? 'fleetCounts' : 'fleetSummary')}
              >
                {['running', 'waiting', 'delayed', 'offline'].map((state) =>
                  key ? (
                    <span key={state}>
                      {t(`fleet${state}`, {
                        count:
                          state === 'offline'
                            ? offlineCount
                            : fleet.summary[state],
                      })}
                    </span>
                  ) : (
                    <button
                      key={state}
                      aria-pressed={filter === state}
                      onClick={() =>
                        setFilter(filter === state ? 'all' : state)
                      }
                    >
                      {t(`fleet${state}`, {
                        count:
                          state === 'offline'
                            ? offlineCount
                            : fleet.summary[state],
                      })}
                    </button>
                  ),
                )}
                {!key && filter !== 'all' && (
                  <button onClick={() => setFilter('all')}>
                    {t('showAllBuses')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {tileFailure && <p className="route-notice">{t('tilesFailed')}</p>}
        {!key && !ride && (
          <div className="passenger-controls">
            <DirectionControl
              direction={direction}
              onSwap={() => {
                setDirection(
                  direction === 'SOUTHBOUND' ? 'NORTHBOUND' : 'SOUTHBOUND',
                );
                setBusId(null);
              }}
            />
            {bus && (
              <BusSelector
                buses={buses}
                selected={bus}
                freshness={freshness}
                onSelect={setBusId}
              />
            )}
            {fleet?.warnings?.length > 0 && (
              <p className="route-notice">
                <Info size={16} aria-hidden="true" />
                <span>{t('routePreviewNotice')}</span>
              </p>
            )}
          </div>
        )}
        {snapshot?.incident && (
          <p className="route-notice">
            <Info size={16} aria-hidden="true" />
            <span>
              {t('incidentDelay', { reason: snapshot.incident.reason })}
            </span>
          </p>
        )}
        {!connected && fleet && (
          <p className="connection-notice">{t('offline')}</p>
        )}
        {error && (
          <div className="api-notice">
            <p>{t('apiError')}</p>
            <button className="secondary-button" onClick={retry}>
              {t('retry')}
            </button>
          </div>
        )}
        {!fleet && !error && (
          <section className="loading-line" aria-label={t('loading')}>
            <h2>{t('loading')}</h2>
            {[0, 1, 2].map((id) => (
              <div className="skeleton-row" key={id} />
            ))}
          </section>
        )}
        {fleet && !finishedRide && (
          <>
            <div
              className={`passenger-workspace view-${view}`}
              id="passenger-workspace"
              role="tabpanel"
              aria-labelledby={`tab-${view}`}
            >
              <div className="line-column">
                {snapshot && stops.length >= 2 ? (
                  <RouteLine
                    key={`${bus.direction}:${bus.busId}`}
                    stops={stops}
                    bus={bus}
                    snapshot={snapshot}
                    freshness={freshness}
                    journey={journey}
                  />
                ) : !key ? (
                  <section className="empty-line">
                    <h2>{t('noMatchingBuses')}</h2>
                    <button
                      className="secondary-button"
                      onClick={() => setFilter('all')}
                    >
                      {t('showAllBuses')}
                    </button>
                  </section>
                ) : null}
              </div>
              <div className="right-column">
                {view === 'map' && (
                  <section
                    className="map-phase-placeholder"
                    aria-label={t('mapReference')}
                  >
                    <h2>{t('mapReference')}</h2>
                    <RouteMap
                      coordinates={coordinates}
                      stops={stops}
                      bus={bus}
                      onLine={() => {
                        setView('line');
                        setTileFailure(true);
                      }}
                    />
                    <button
                      className="secondary-button"
                      onClick={() => setView('line')}
                    >
                      {t('backToLine')}
                    </button>
                  </section>
                )}
                {snapshot && stops.length >= 2 && (
                  <BusPanel
                    bus={bus}
                    snapshot={snapshot}
                    freshness={freshness}
                    stops={stops}
                    destination={journey?.to}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </main>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {dashboard === 'user' && snapshot
          ? t('stopAnnouncement', { stop: snapshot.nextStop.name })
          : ''}
      </p>
    </div>
  );
}
