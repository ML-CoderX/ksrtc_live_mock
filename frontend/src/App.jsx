import { useState } from 'react';
import { Info } from 'lucide-react';
import SimBanner from './components/SimBanner.jsx';
import Header, { PassengerTabs } from './components/Header.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import DirectionControl from './components/DirectionControl.jsx';
import BusSelector from './components/BusSelector.jsx';
import RouteLine from './components/RouteLine.jsx';
import BusPanel from './components/BusPanel.jsx';
import TripPlanner from './components/TripPlanner.jsx';
import useFleet from './hooks/useFleet.js';
import useDashboardRoute from './hooks/useDashboardRoute.js';
import useTripPlan from './hooks/useTripPlan.js';
import { fleetBuses, lineSnapshot } from './lib/liveFleet.js';
import { getFreshness } from './lib/journey.js';
import { t } from './i18n.js';

export default function App() {
  const { fleet, error, connected, now, retry } = useFleet();
  const dashboard = useDashboardRoute();
  const [direction, setDirection] = useState('SOUTHBOUND');
  const [busId, setBusId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState('line');
  const [language, setLanguage] = useState('en');
  const [fields, setFields] = useState({ from: '', to: '' });
  const [preferred, setPreferred] = useState(null);
  const plannerStops = fleet?.stops?.SOUTHBOUND ?? [];
  const findStop = (value) =>
    plannerStops.find(
      (stop) => stop.name.toLowerCase() === value.trim().toLowerCase(),
    );
  const from = findStop(fields.from);
  const to = findStop(fields.to);
  const plan = useTripPlan(from?.id, to?.id, dashboard === 'user');
  const { key, response } = plan;
  const options = response?.data?.results ?? [];
  const preferredId = preferred?.key === key ? preferred.busId : null;
  const option =
    options.find((item) => item.busId === preferredId) ?? options[0];
  const lastOption =
    response?.lastOptions.find((item) => item.busId === preferredId) ??
    response?.lastOptions[0];
  const journeyDirection =
    from && to && (from.sequence < to.sequence ? 'SOUTHBOUND' : 'NORTHBOUND');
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
        item.busId === option.busId && item.direction === journeyDirection,
    );
  const journey = key ? { from, to } : null;
  const buses = fleet ? fleetBuses(fleet, direction, filter, now) : [];
  // Pick one moving bus when data first arrives; retain that identity through
  // its turnaround rather than silently choosing a different running bus.
  if (busId === null && buses.length > 0)
    setBusId(
      (buses.find((item) => item.status === 'RUNNING') ?? buses[0]).busId,
    );
  const bus = key
    ? (journeyBus ?? lastBus)
    : (buses.find((item) => item.busId === busId) ?? buses[0]);
  const snapshot = bus ? lineSnapshot(bus) : null;
  const stops = fleet?.stops?.[bus?.direction ?? direction] ?? [];
  const freshness = bus ? getFreshness(bus.updatedAt, now) : null;
  const offlineCount = fleet?.buses.filter(
    (item) => getFreshness(item.updatedAt, now).ageSeconds > 120,
  ).length;
  return (
    <div className="karavali-app">
      <SimBanner />
      <Header
        dashboard={dashboard}
        fleet={fleet}
        language={language}
        onLanguageChange={setLanguage}
      />
      {dashboard === 'admin' && (
        <AdminDashboard
          fleet={fleet}
          connected={connected}
          error={error}
          retry={retry}
          language={language}
        />
      )}
      <main className="passenger-shell" hidden={dashboard !== 'user'}>
        <TripPlanner
          stops={plannerStops}
          fields={fields}
          onChange={setFields}
          plan={plan}
          selected={bus?.busId}
          onSelect={(id) => {
            setPreferred({ key, busId: id });
            setView('line');
          }}
          now={now}
        />
        <PassengerTabs view={view} onViewChange={setView} />
        {!key && (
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
        {language === 'kn' && (
          <p className="translation-notice" lang="en">
            {t('translationPending')}
          </p>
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
        {fleet && (
          <>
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
                    onClick={() => setFilter(filter === state ? 'all' : state)}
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
                    <p>{t('mapDeferred')}</p>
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
