import { useEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import StopRow from './StopRow.jsx';
import BusMarker from './BusMarker.jsx';
import { stopState, STOP_PITCH, STOP_ORIGIN } from '../lib/lineView.js';
import { useI18n } from '../i18n.js';
import { visibleRoute, projectVisibleSnapshot } from '../lib/liveFleet.js';

export default function RouteLine({
  stops: allStops,
  bus,
  snapshot,
  freshness,
  journey,
}) {
  const { t } = useI18n();
  const viewport = useRef(null);
  const marker = useRef(null);
  const initial = useRef(true);
  const [following, setFollowing] = useState(true);
  const [busVisible, setBusVisible] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const stops = visibleRoute(allStops, snapshot, showAll);
  const hiddenCount =
    visibleRoute(allStops, snapshot, true).length -
    visibleRoute(allStops, snapshot, false).length;
  const projection = projectVisibleSnapshot(allStops, stops, snapshot.position);
  const markerY = projection?.markerY;
  const lastIndex = projection?.lastIndex ?? -1;
  const pathHeight = (stops.length - 1) * STOP_PITCH;
  const journeyStart = stops.findIndex((stop) => stop.id === journey?.from.id);
  const journeyEnd = stops.findIndex((stop) => stop.id === journey?.to.id);
  const hasJourney = journeyStart >= 0 && journeyEnd > journeyStart;
  useEffect(() => {
    if (!marker.current || !viewport.current) return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setBusVisible(entry.isIntersecting && entry.intersectionRatio >= 0.95),
      { root: viewport.current, threshold: [0, 0.95, 1] },
    );
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [markerY, showAll]);
  useEffect(() => {
    if (!following || markerY === undefined || !viewport.current) return;
    const first = initial.current;
    initial.current = false;
    const frame = requestAnimationFrame(() =>
      viewport.current?.scrollTo({
        top: Math.max(0, markerY - viewport.current.clientHeight / 2),
        behavior:
          first || window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [markerY, following]);
  function jump(event) {
    setFollowing(true);
    if (markerY !== undefined)
      viewport.current?.scrollTo({
        top: Math.max(0, markerY - viewport.current.clientHeight / 2),
        behavior:
          event.detail === 0 ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
      });
    viewport.current?.focus({ preventScroll: true });
  }
  return (
    <section
      className={`route-line-card ${freshness.state === 'Stale' ? 'is-stale' : ''}`}
      aria-label={t('routeLine')}
    >
      <div className="route-card-heading">
        <h2>{t('routeLine')}</h2>
        <span>{t('stops', { count: stops.length })}</span>
      </div>
      {hasJourney && (
        <p className="route-journey-label">
          {t('journeySpan', { from: journey.from.name, to: journey.to.name })}
        </p>
      )}
      {hiddenCount > 0 && (
        <button
          className="ghost-button show-stops"
          aria-pressed={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {t(showAll ? 'hideSkippedStops' : 'showAllStops', {
            count: hiddenCount,
          })}
        </button>
      )}
      <div
        className="route-scroll"
        style={{ maxHeight: stops.length * STOP_PITCH }}
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label={t('routeScroll')}
        onWheel={() => setFollowing(false)}
        onTouchStart={() => setFollowing(false)}
        onPointerDown={() => setFollowing(false)}
        onKeyDown={(event) => {
          if (
            [
              'ArrowUp',
              'ArrowDown',
              'PageUp',
              'PageDown',
              'Home',
              'End',
              ' ',
            ].includes(event.key)
          )
            setFollowing(false);
        }}
      >
        <div
          className="route-track"
          style={{ height: stops.length * STOP_PITCH }}
        >
          <div
            className={`remaining-segments ${hasJourney ? 'outside-journey-rail' : ''}`}
            style={{ height: pathHeight }}
            aria-hidden="true"
          />
          {hasJourney && (
            <div
              className="remaining-segments journey-rail"
              aria-hidden="true"
              style={{
                top: STOP_ORIGIN + journeyStart * STOP_PITCH,
                height: (journeyEnd - journeyStart) * STOP_PITCH,
              }}
            />
          )}
          <div
            className="completed-segments"
            style={{
              height: pathHeight,
              transform: `scaleY(${projection ? (projection.markerY - STOP_ORIGIN) / pathHeight : 0})`,
            }}
            aria-hidden="true"
          />
          <ol className="route-stops">
            {stops.map((stop, index) => (
              <StopRow
                key={stop.id}
                stop={stop}
                state={stopState(
                  stop,
                  allStops.findIndex((item) => item.id === stop.id),
                  allStops,
                  snapshot,
                )}
                passed={index <= lastIndex}
                times={snapshot.stopTimes[stop.id]}
                freshness={freshness}
                outsideJourney={
                  hasJourney && (index < journeyStart || index > journeyEnd)
                }
                journeyRole={
                  hasJourney &&
                  (index === journeyStart
                    ? 'journeyFrom'
                    : index === journeyEnd
                      ? 'journeyTo'
                      : null)
                }
                distance={
                  index < stops.length - 1
                    ? stops[index + 1].distance_from_start_km -
                      stop.distance_from_start_km
                    : null
                }
                distanceTop={
                  index === lastIndex
                    ? projection.segmentProgress <= 0.5
                      ? 128
                      : 64
                    : 96
                }
              />
            ))}
          </ol>
          <BusMarker
            markerRef={marker}
            bus={bus}
            snapshot={snapshot}
            projection={projection}
            freshness={freshness}
          />
        </div>
      </div>
      {!busVisible && projection && (
        <button className="jump-to-bus secondary-button" onClick={jump}>
          <LocateFixed size={20} aria-hidden="true" />
          {t('jumpToBus')}
        </button>
      )}
    </section>
  );
}
