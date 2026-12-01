import { ArrowLeftRight } from 'lucide-react';
import { useI18n } from '../i18n.js';

export default function DirectionControl({ direction, onSwap }) {
  const { t } = useI18n();
  const from = t(direction === 'SOUTHBOUND' ? 'fromTown' : 'toTown');
  const to = t(direction === 'SOUTHBOUND' ? 'toTown' : 'fromTown');
  return (
    <div
      className="direction-control"
      aria-label={t('routeLabel', { from, to })}
    >
      <span className="direction-origin">{from}</span>
      <button
        className="icon-button"
        onClick={onSwap}
        aria-label={t('swapDirection', { from: to, to: from })}
      >
        <ArrowLeftRight size={24} aria-hidden="true" />
      </button>
      <span className="direction-destination">{to}</span>
    </div>
  );
}
