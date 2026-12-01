import { BusFront, Clock3, Map, Route } from 'lucide-react';
import { useI18n } from '../i18n.js';

const simClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export default function Header({
  dashboard,
  fleet,
  language,
  onLanguageChange,
}) {
  const { passengerTime, t } = useI18n();
  const { simulatedAt, speedMultiplier } = fleet ?? {};
  const clock =
    simulatedAt &&
    Number.isFinite(Date.parse(simulatedAt)) &&
    Number.isFinite(speedMultiplier)
      ? t('simTime', {
          time: passengerTime(simClock.format(new Date(simulatedAt))),
          speed: speedMultiplier,
        })
      : t('simTimeUnavailable');

  return (
    <header className="karavali-header">
      <a className="karavali-wordmark" href="#/user">
        <BusFront size={25} strokeWidth={1.8} aria-hidden="true" />
        {t('brand')}
      </a>
      <nav className="dashboard-switch" aria-label={t('dashboards')}>
        {['user', 'admin'].map((id) => (
          <a
            key={id}
            href={'#/' + id}
            aria-current={dashboard === id ? 'page' : undefined}
          >
            {t(id)}
          </a>
        ))}
      </nav>
      <p className="sim-clock">
        <Clock3 size={16} aria-hidden="true" />
        <span>{clock}</span>
      </p>
      <div className="language-control" role="group" aria-label={t('language')}>
        <button
          lang="en"
          aria-pressed={language === 'en'}
          onClick={() => onLanguageChange('en')}
        >
          {t('english')}
        </button>
        <button
          lang="kn"
          aria-pressed={language === 'kn'}
          onClick={() => onLanguageChange('kn')}
        >
          {t('kannada')}
        </button>
      </div>
    </header>
  );
}

export function PassengerTabs({ view, onViewChange }) {
  const { t } = useI18n();
  function navigate(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 'line'
        : event.key === 'End'
          ? 'map'
          : view === 'line'
            ? 'map'
            : 'line';
    onViewChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  }
  return (
    <div
      className="header-tabs"
      role="tablist"
      aria-label={t('passengerView')}
      onKeyDown={navigate}
    >
      {['line', 'map'].map((id) => (
        <button
          key={id}
          id={`tab-${id}`}
          role="tab"
          aria-controls="passenger-workspace"
          aria-selected={view === id}
          tabIndex={view === id ? 0 : -1}
          onClick={() => onViewChange(id)}
        >
          {id === 'line' ? (
            <Route size={16} aria-hidden="true" />
          ) : (
            <Map size={16} aria-hidden="true" />
          )}
          {t(id)}
        </button>
      ))}
    </div>
  );
}
