import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import route from '../../../data/route.json';

export default function RouteMap({ direction }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const [tileStatus, setTileStatus] = useState('loading');
  useEffect(() => {
    const bounds = L.latLngBounds(
      route.endpoints.map((point) => [point.lat, point.lng]),
    );
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      zoomControl: false,
    });
    mapRef.current = map;
    map.fitBounds(bounds.pad(0.14));
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);
    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
        maxZoom: 19,
      },
    );
    let loaded = 0;
    let failed = 0;
    tiles.on('tileload', () => {
      loaded++;
    });
    tiles.on('tileerror', () => {
      failed++;
    });
    tiles.on('loading', () => {
      loaded = 0;
      failed = 0;
      setTileStatus('loading');
    });
    tiles.on('load', () =>
      setTileStatus(
        failed > 0 ? 'unavailable' : loaded > 0 ? 'ready' : 'unavailable',
      ),
    );
    tiles.addTo(map);
    const timeout = window.setTimeout(
      () =>
        setTileStatus((status) =>
          status === 'loading' ? 'unavailable' : status,
        ),
      12000,
    );
    if (route.geometry) {
      L.geoJSON(
        { type: 'Feature', properties: {}, geometry: route.geometry },
        {
          style: {
            color: getComputedStyle(document.documentElement)
              .getPropertyValue('--red-600')
              .trim(),
            weight: 4,
            opacity: 0.85,
          },
        },
      ).addTo(map);
    }
    route.endpoints.forEach((point, index) => {
      L.marker([point.lat, point.lng], {
        icon: L.divIcon({
          className: 'endpoint-marker',
          html: `<span>${index === 0 ? 'B' : 'K'}</span>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
        title: `${point.name} town center`,
      })
        .addTo(map)
        .bindTooltip(`${point.name} · town center`, {
          permanent: true,
          direction: index === 0 ? 'top' : 'bottom',
          offset: [0, index === 0 ? -12 : 12],
        });
    });
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(container.current);
    return () => {
      window.clearTimeout(timeout);
      resize.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  return (
    <section className="map-panel" aria-label="Bhatkal to Kundapur route map">
      <div
        ref={container}
        className="map"
        role="region"
        aria-label="Interactive OpenStreetMap. Use plus and minus to zoom."
      />
      <div className="map-caption">
        <span className="route-line" />
        {direction === 'south' ? 'Bhatkal → Kundapur' : 'Kundapur → Bhatkal'}
        <span className="map-caption-detail">Route preview</span>
      </div>
      <button
        className="fit-button"
        onClick={() =>
          mapRef.current?.fitBounds(
            L.latLngBounds(
              route.endpoints.map((point) => [point.lat, point.lng]),
            ).pad(0.14),
          )
        }
      >
        Fit route <span aria-hidden="true">↗</span>
      </button>
      {tileStatus !== 'ready' && (
        <p className="map-message" role="status">
          {tileStatus === 'loading'
            ? 'Loading OpenStreetMap…'
            : 'Map tiles unavailable. Town centers and the saved route remain visible; route details are listed alongside.'}
        </p>
      )}
    </section>
  );
}
