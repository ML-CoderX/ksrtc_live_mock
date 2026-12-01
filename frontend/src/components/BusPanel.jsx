import { useRef, useState } from 'react';
import { ChevronUp, ChevronDown, Gauge, MapPin } from 'lucide-react';
import { OperatorChip } from './BusSelector.jsx';
import EtaBlock from './EtaBlock.jsx';
import FreshnessChip from './FreshnessChip.jsx';
import useMediaQuery from '../hooks/useMediaQuery.js';
import { useI18n } from '../i18n.js';

export default function BusPanel({
  bus,
  snapshot,
  stops,
  freshness,
  destination,
}) {
  const { t, passengerTime, passengerTimeRange, stopName } = useI18n();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef(null);
  const terminal = stops.at(-1);
  const arrivalStop = destination ?? terminal;
  const arrival = snapshot.stopTimes[arrivalStop.id];
  const visible = desktop || expanded;
  return (
    <aside
      className={`bus-panel ${expanded ? 'is-expanded' : ''}`}
      aria-label={t('busPanel')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded && !desktop) {
          setExpanded(false);
          toggle.current?.focus();
        }
      }}
    >
      <button
        className="sheet-toggle"
        ref={toggle}
        aria-expanded={expanded}
        aria-controls="bus-panel-details"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="sr-only">
          {t(expanded ? 'collapsePanel' : 'expandPanel')}.{' '}
        </span>
        <span className="sheet-grip" aria-hidden="true" />
        <span className="sheet-quick">
          <span>
            <strong className="bus-number">{bus.number}</strong>
            <span>
              {freshness.state === 'Stale'
                ? t('lastKnownPosition')
                : stopName(snapshot.nextStop.name)}
            </span>
          </span>
          <span className="sheet-quick-eta">
            {freshness.state === 'Stale' ? (
              <MapPin size={24} aria-hidden="true" />
            ) : (
              <>
                {snapshot.etaRange ? (
                  <>
                    {snapshot.etaRange.minMinutes}-
                    {snapshot.etaRange.maxMinutes}
                    <small>{t('minutes')}</small>
                  </>
                ) : (
                  <MapPin size={24} aria-label={t('estimateUnavailable')} />
                )}
              </>
            )}
            {expanded ? (
              <ChevronDown size={20} aria-hidden="true" />
            ) : (
              <ChevronUp size={20} aria-hidden="true" />
            )}
          </span>
        </span>
      </button>
      <div
        id="bus-panel-details"
        className="bus-panel-details"
        hidden={!visible}
      >
        <div className="panel-bus-heading">
          <strong className="bus-number">{bus.number}</strong>
          <div>
            <OperatorChip type={bus.operatorType} />
            <span className="service-chip">
              {t(
                bus.serviceType === 'FAST' ? 'serviceFast' : 'serviceOrdinary',
              )}
            </span>
          </div>
        </div>
        {snapshot.incident && (
          <p className="freshness-chip delayed">
            {t('incidentDelay', { reason: snapshot.incident.reason })}
          </p>
        )}
        <div className="panel-eta">
          <span className="field-label">
            {t(freshness.state === 'Stale' ? 'lastPassed' : 'nextStop')}
          </span>
          <EtaBlock snapshot={snapshot} freshness={freshness} />
        </div>
        <div className="panel-speed">
          <Gauge size={24} aria-hidden="true" />
          <span>
            {t(freshness.state === 'Stale' ? 'lastKnownSpeed' : 'speed')}
          </span>
          <strong>{t('speedLabel', { speed: snapshot.speedKmh })}</strong>
        </div>
        <div className="route-progress-block">
          <div>
            <span>{t('progress')}</span>
            <strong>{snapshot.progressPercent.toFixed(0)}%</strong>
          </div>
          <progress
            max={100}
            value={snapshot.progressPercent}
            aria-label={t('progressAccessible', {
              percent: snapshot.progressPercent.toFixed(0),
            })}
          />
          <div className="progress-terminals">
            <span>{stopName(stops[0].displayName || stops[0].name)}</span>
            <span>{stopName(terminal.displayName || terminal.name)}</span>
          </div>
          <p>{t('remaining', { distance: snapshot.remainingKm.toFixed(1) })}</p>
        </div>
        <FreshnessChip freshness={freshness} />
        <div className="terminal-arrival">
          <h3>
            {t('terminalArrival', {
              stop: arrivalStop.displayName || arrivalStop.name,
            })}
          </h3>
          <dl>
            <div>
              <dt>{t('scheduled')}</dt>
              <dd>
                <time>{passengerTime(arrival?.scheduled)}</time>
              </dd>
            </div>
            <div>
              <dt>{t('estimated')}</dt>
              <dd>
                {freshness.state === 'Stale' || !arrival
                  ? t('dash')
                  : passengerTimeRange(
                      arrival.estimatedStart,
                      arrival.estimatedEnd,
                    )}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </aside>
  );
}
