import { MoveHorizontal } from 'lucide-react';
import { useI18n } from '../i18n.js';

// A schematic of the corridor. Horizontal spacing follows route kilometres.
export default function CorridorDiagram({ stops, fields }) {
  const { t, stopName } = useI18n();
  const total = stops.at(-1)?.distance_from_start_km;
  if (!(total > 0) || stops.length < 2) return null;
  const x = (stop) => 8 + (304 * stop.distance_from_start_km) / total;
  const y = (position) => 44 - Math.min(24, Math.max(0, position - 140));
  const points = (a, b) =>
    [a, ...[140, 164].filter((turn) => turn > a && turn < b), b]
      .map((position) => [position, y(position)].join(','))
      .join(' ');
  const endpoints = [fields.from, fields.to].map((name) =>
    stops.find((stop) => stop.name.toLowerCase() === name.trim().toLowerCase()),
  );
  const selected = endpoints.every(Boolean) && endpoints[0] !== endpoints[1];
  const [low, high] = selected
    ? endpoints.map(x).sort((a, b) => a - b)
    : [8, 312];
  return (
    <figure className="corridor">
      <figcaption>
        <strong>
          {t('fromTown')} <MoveHorizontal size={20} aria-hidden="true" />{' '}
          {t('toTown')}
        </strong>
        <span>
          {t('corridorFacts', {
            distance: total.toFixed(1),
            count: stops.length,
          })}
        </span>
      </figcaption>
      <svg viewBox="0 0 320 68" aria-hidden="true" focusable="false">
        <polyline className="corridor-track" points={points(8, 312)} />
        <polyline className="corridor-active" points={points(low, high)} />
        {stops.map((stop, index) => {
          const position = x(stop);
          const terminal = index === 0 || index === stops.length - 1;
          return (
            <g
              key={stop.id}
              className={position >= low && position <= high ? 'in-trip' : ''}
            >
              <title>{stopName(stop.name)}</title>
              <circle
                cx={position}
                cy={y(position)}
                r={terminal || endpoints.includes(stop) ? 5 : 3.2}
              />
              {['shiroor', 'trasi'].includes(stop.id) && (
                <text
                  x={position}
                  y={y(position) + (stop.id === 'trasi' ? 22 : -12)}
                  textAnchor="middle"
                >
                  {stopName(stop.displayName || stop.name)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
