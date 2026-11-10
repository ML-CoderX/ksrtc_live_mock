import { t } from '../i18n.js';

export default function AdminDashboard({
  fleet,
  connected,
  error,
  retry,
  language,
}) {
  return (
    <main className="passenger-shell admin-shell">
      <h1>{t('adminDashboard')}</h1>
      {language === 'kn' && (
        <p className="translation-notice" lang="en">
          {t('translationPending')}
        </p>
      )}
      <section
        className="admin-overview"
        aria-labelledby="admin-overview-heading"
      >
        <h2 id="admin-overview-heading">{t('adminPreview')}</h2>
        {error ? (
          <>
            <p>{t('apiError')}</p>
            <button className="secondary-button" onClick={retry}>
              {t('retry')}
            </button>
          </>
        ) : (
          <p>
            {t(
              !fleet
                ? 'adminLoading'
                : connected
                  ? 'adminConnected'
                  : 'adminDisconnected',
            )}
          </p>
        )}
        {fleet && <p>{t('adminFleetCount', { count: fleet.buses.length })}</p>}
        <p className="admin-pending">{t('adminPending')}</p>
      </section>
    </main>
  );
}
