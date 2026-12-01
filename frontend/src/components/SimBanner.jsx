import { Info } from 'lucide-react';
import { useI18n } from '../i18n.js';
import { messages } from '../../../shared/i18n.js';

export default function SimBanner() {
  const { t, language } = useI18n();
  return (
    <div className="sim-banner">
      <Info size={16} aria-hidden="true" />
      <span lang="en">{messages.en.simulationBanner}</span>
      {language === 'kn' && <span>{t('simulationBanner')}</span>}
    </div>
  );
}
