import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import './review.css';
import stopData from '../../data/stops.json';
import candidateData from '../../data/stop-candidates.json';

function CandidateMap({ points }) {
  const container = useRef(null);
  useEffect(() => {
    const map = L.map(container.current, { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(map);
    const group = L.featureGroup();
    for (const point of points) {
      const marker = L.marker([point.lat, point.lng], {
        icon: L.divIcon({
          className: 'review-pin',
          html: `<span>${point.code}</span>`,
          iconSize: [38, 30],
          iconAnchor: [19, 15],
        }),
        title: `${point.code}: ${point.label}`,
      });
      const popup = document.createElement('div');
      const text = document.createElement('p');
      text.textContent = `${point.code} · ${point.label} (${point.kind})`;
      const link = document.createElement('a');
      link.href = point.sourceUrl;
      link.textContent = 'Open this OSM feature';
      link.target = '_blank';
      link.rel = 'noreferrer';
      popup.append(text, link);
      marker.bindPopup(popup).addTo(group);
    }
    group.addTo(map);
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 16);
    else
      map.fitBounds(group.getBounds().pad(0.25), {
        maxZoom: 17,
        padding: [24, 24],
      });
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      map.remove();
    };
  }, [points]);
  return (
    <div
      className="review-map"
      ref={container}
      aria-label="OSM candidate points for selected stop"
    />
  );
}

export default function StopReview() {
  const [selected, setSelected] = useState('shiroor');
  const stop = stopData.stops.find((item) => item.id === selected);
  // Derived once per selected stop so a render does not recreate the Leaflet map.
  const [allPoints] = useState(() =>
    Object.fromEntries(
      stopData.stops.map((item) => [
        item.id,
        candidateData.candidates.filter((point) =>
          item.candidates.includes(point.code),
        ),
      ]),
    ),
  );
  const points = allPoints[selected];
  const pending = stopData.stops.filter((item) => item.lat === null).length;
  return (
    <>
      <div className="simulation-banner">
        <strong>Simulated GPS – college demonstration</strong>
        <span>Coordinate review</span>
      </div>
      <main className="review-page">
        <header className="review-header">
          <div>
            <a href="/">← Passenger map</a>
            <h1>Choose the stop locations</h1>
            <p>
              The {stopData.stops.length} names and their order are confirmed.{' '}
              {pending
                ? `${pending} coordinates still need your choice.`
                : 'All coordinates have been selected.'}
            </p>
          </div>
          <span className="demo-label">Stage 2 · data review</span>
        </header>
        <p className="review-instructions">
          Select a stop, inspect the real OSM points, then reply in chat with
          the candidate code or an OpenStreetMap pin link. A village or landmark
          is a reference, not a verified bus stand. Context-only points help you
          locate the area.
        </p>
        <div className="review-grid">
          <nav className="review-stop-list" aria-label="Confirmed stops">
            {stopData.stops.map((item) => (
              <button
                key={item.id}
                aria-pressed={item.id === selected}
                onClick={() => setSelected(item.id)}
              >
                <span>{item.sequence}</span>
                <span>
                  {item.name}
                  <small>
                    {item.lat === null
                      ? 'Coordinate choice needed'
                      : item.provenance?.selection === 'exact-osm-transit'
                        ? 'Exact KSRTC station found'
                        : 'User-selected reference'}
                  </small>
                </span>
              </button>
            ))}
          </nav>
          <section className="review-detail">
            <div className="review-stop-title">
              <h2>
                {stop.sequence}. {stop.name}
              </h2>
              <p>{stop.note}</p>
            </div>
            <CandidateMap points={points} />
            <div className="candidate-list">
              {points.map((point) => (
                <article key={point.code}>
                  <div>
                    <strong>{point.code}</strong>
                    <h3>{point.label}</h3>
                    <small>
                      {point.kind.replaceAll('-', ' ')} ·{' '}
                      {point.coordinateMethod.replaceAll('-', ' ')}
                    </small>
                  </div>
                  <p>
                    {point.lat}, {point.lng}
                  </p>
                  <a href={point.sourceUrl} target="_blank" rel="noreferrer">
                    Inspect on OpenStreetMap ↗
                  </a>
                </article>
              ))}
            </div>
          </section>
        </div>
        <footer className="review-footer">
          No coordinates are saved by clicking this review map. Route
          regeneration and seeding wait for your selections. Map data ©
          OpenStreetMap contributors · ODbL.
        </footer>
      </main>
    </>
  );
}
