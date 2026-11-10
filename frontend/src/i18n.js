const en = {
  brand: 'Karavali',
  dashboards: 'Dashboard',
  user: 'User',
  admin: 'Admin',
  adminDashboard: 'Admin dashboard',
  adminPreview: 'Live fleet overview',
  adminFleetCount: '{count} simulated buses',
  adminConnected: 'Fleet connected',
  adminDisconnected: 'Fleet connection unavailable',
  adminLoading: 'Connecting to the fleet',
  adminPending:
    'GPS integration, speed and delay controls, and stop editing will appear here in later stages.',
  simTime: 'Sim time {time} - {speed}x',
  simTimeUnavailable: 'Sim time unavailable',
  plannerHeading: 'Where do you want to go?',
  plannerfrom: 'From',
  plannerto: 'Destination',
  plannerOriginHint:
    'Choose a destination to find your nearest stop, or enter a From stop yourself.',
  chooseStop: 'Search stops',
  swapStops: 'Swap From and To',
  useLocation: 'Use my location',
  locating: 'Finding nearest stop',
  locationUnavailable: 'Location is unavailable. Choose a From stop instead.',
  sameStops: 'From and To must be different stops.',
  chooseKnownStops: 'Choose a From and To stop from the route suggestions.',
  findingBuses: 'Finding buses…',
  plannerError: 'Could not load trip options. Trying again…',
  noPlannedBuses: 'No buses expected in the next 2 hours.',
  tripOptions: 'Buses for your trip',
  bestOption: 'Best option',
  alternative: 'Alternative',
  atStopNow: 'At stop now',
  pickupRange: 'Arrives at {stop} in {minMinutes}-{maxMinutes} min',
  dropoffRange: 'Reaches {stop} at {time}',
  waitingDeparture: 'Waiting at terminal, departs {time}',
  onTheWay: 'On the way',
  journeySpan: 'Your trip · {from} to {to}',
  journeyFrom: 'Board here',
  journeyTo: 'Get off here',
  fleetoffline: '{count} offline',
  fleetCounts: 'Fleet summary',
  simulationBanner: 'Simulated GPS - college demonstration',
  passengerView: 'Passenger view',
  line: 'Line',
  map: 'Map',
  language: 'Language',
  english: 'EN',
  kannada: 'ಕನ್ನಡ',
  translationPending:
    'Kannada translations are awaiting review. English is shown.',
  routeLabel: '{from} to {to}',
  swapDirection: 'Swap direction: {from} to {to}',
  fromTown: 'Bhatkal',
  toTown: 'Kundapur',
  chooseBus: 'Choose a bus',
  availableBuses: 'Buses in this direction',
  operatorKsrtc: 'KSRTC',
  serviceFast: 'Fast',
  serviceOrdinary: 'Ordinary',
  fresh: 'Fresh',
  delayed: 'Delayed',
  incidentDelay: 'Delayed - {reason}',
  stale: 'Stale',
  liveAgo: 'Live - {seconds}s ago',
  delayedAgo: 'Delayed - {seconds}s ago',
  noSignalAgo: 'No signal - last seen {minutes} min ago',
  unknownAge: 'No signal - update time unavailable',
  stops: '{count} stops',
  routeLine: 'Route line',
  routeScroll: 'Route stops. Scroll to explore; Jump to bus resumes following.',
  scheduled: 'Scheduled',
  estimated: 'Estimated',
  estimateShort: 'Est.',
  estimateUnavailable: 'Estimate unavailable',
  start: 'Start',
  end: 'End',
  passed: 'Passed',
  next: 'Next',
  upcoming: 'Upcoming',
  notStopping: 'Not stopping',
  legDistance: '{distance} km',
  legDistanceLabel: '{distance} kilometres to the next stop',
  stopAnnouncement: 'Next stop: {stop}.',
  stopAccessible: '{stop}. {state}. Scheduled {scheduled}. {estimate}',
  estimatedAccessible: 'Estimated {start} to {end}.',
  noEstimateAccessible: 'Arrival estimate unavailable.',
  jumpToBus: 'Jump to bus',
  busPosition: '{bus}. {percent} percent of the segment from {last} to {next}.',
  speedLabel: '{speed} km/h',
  lastKnownSpeed: 'Last known speed',
  speed: 'Speed',
  nextStop: 'Next stop',
  etaTo: 'to {stop}',
  minutes: 'min',
  lastKnownPosition: 'Last known position',
  lastPassed: 'Last stop passed',
  etaRangeLabel: '{min} to {max} minutes to {stop}',
  busPanel: 'Bus information',
  expandPanel: 'Expand bus information',
  collapsePanel: 'Collapse bus information',
  progress: 'Route progress',
  remaining: '{distance} km remaining',
  terminalArrival: 'Arrival at {stop}',
  progressAccessible: '{percent} percent of route complete',
  mapDeferred:
    'Map view is not connected yet. Use Line view for current simulated positions.',
  routePreviewNotice:
    'Route preview: two verified town references. Intermediate stop coordinates await approval.',
  offline: 'Connection unavailable. Showing last known positions.',
  apiError: 'Bus data is unavailable. Check the backend and try again.',
  retry: 'Retry',
  loading: 'Loading buses',
  fleetSummary: 'Fleet summary. Filter the bus selector.',
  fleetrunning: '{count} running',
  fleetwaiting: '{count} waiting',
  fleetdelayed: '{count} delayed',
  showAllBuses: 'All buses',
  noMatchingBuses: 'No buses match this filter in this direction.',
  waitingAtTerminal: 'Waiting at terminal',
  running: 'Running',
  showAllStops: 'Show all stops ({count} not stopping)',
  hideSkippedStops: 'Hide not-stopping rows',
  backToLine: 'Back to Line',
  mapReference: 'Map view',
  dash: '—',
  range: '{start}-{end}',
  timeAm: 'am',
  timePm: 'pm',
};

export const messages = {
  en,
  kn: Object.fromEntries(
    Object.keys(en).map((key) => [key, 'TODO: reviewed translation']),
  ),
};
// Unreviewed Kannada never replaces safety/status copy. The selected-language notice explains the English fallback.
export function t(key, values = {}, language = 'en') {
  const candidate = messages[language]?.[key];
  const template =
    candidate && candidate !== 'TODO: reviewed translation'
      ? candidate
      : en[key];
  if (template === undefined) throw new Error(`Missing i18n key: ${key}`);
  return template.replace(/\{(\w+)\}/g, (_, name) =>
    String(values[name] ?? `{${name}}`),
  );
}

export function passengerTime(value, includePeriod = true) {
  if (!value) return t('dash');
  const [hour, minute] = value.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')}${includePeriod ? ` ${t(hour < 12 ? 'timeAm' : 'timePm')}` : ''}`;
}

export function passengerTimeRange(start, end) {
  if (!start || !end) return t('dash');
  const period = (value) => Math.floor(Number(value.split(':')[0]) / 12);
  const samePeriod = period(start) === period(end);
  return t('range', {
    start: passengerTime(start, !samePeriod),
    end: passengerTime(end),
  });
}
