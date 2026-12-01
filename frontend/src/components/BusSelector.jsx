import { useRef } from 'react';
import { Bus, ChevronDown, CircleCheck, Clock3, WifiOff } from 'lucide-react';
import FreshnessChip from './FreshnessChip.jsx';
import { useI18n } from '../i18n.js';

export function OperatorChip() {
  const { t } = useI18n();
  return (
    <span className="operator-chip ksrtc">
      <Bus size={16} aria-hidden="true" />
      {t('operatorKsrtc')}
    </span>
  );
}
export default function BusSelector({ buses, selected, freshness, onSelect }) {
  const { t } = useI18n();
  const disclosure = useRef(null);
  function choose(bus) {
    onSelect(bus.busId);
    disclosure.current.open = false;
    disclosure.current.querySelector('summary').focus();
  }
  return (
    <div className="bus-selector-area">
      <details
        className="bus-selector"
        ref={disclosure}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            disclosure.current.open = false;
            disclosure.current.querySelector('summary').focus();
          }
        }}
      >
        <summary>
          <span className="sr-only">{t('chooseBus')}. </span>
          <span className="selected-bus-content">
            <OperatorChip type={selected.operatorType} />
            <strong className="bus-number">{selected.number}</strong>
            <span className="service-chip">
              {t(
                selected.serviceType === 'FAST'
                  ? 'serviceFast'
                  : 'serviceOrdinary',
              )}
            </span>
          </span>
          <ChevronDown size={20} aria-hidden="true" />
        </summary>
        <ul className="bus-options" aria-label={t('availableBuses')}>
          {buses.map((bus) => {
            const Icon =
              bus.freshness === 'Fresh'
                ? CircleCheck
                : bus.freshness === 'Delayed'
                  ? Clock3
                  : WifiOff;
            return (
              <li key={bus.busId}>
                <button
                  aria-pressed={bus.busId === selected.busId}
                  className={bus.busId === selected.busId ? 'is-selected' : ''}
                  onClick={() => choose(bus)}
                >
                  <span className="option-identity">
                    <OperatorChip type={bus.operatorType} />
                    <strong className="bus-number">{bus.number}</strong>
                  </span>
                  <span className="option-meta">
                    <span>
                      {t(
                        bus.serviceType === 'FAST'
                          ? 'serviceFast'
                          : 'serviceOrdinary',
                      )}
                    </span>
                    <span>
                      <Icon size={16} aria-hidden="true" />
                      {t(bus.freshness.toLowerCase())}
                    </span>
                  </span>
                  <span className="option-state">
                    {t(
                      bus.status === 'WAITING_AT_TERMINAL'
                        ? 'waitingAtTerminal'
                        : 'running',
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>
      <div className="selected-freshness">
        <FreshnessChip freshness={freshness} />
      </div>
    </div>
  );
}
