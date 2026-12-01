import { Info } from 'lucide-react';
import { t } from '../i18n.js';

export default function SimBanner() {
  return (
    <div className="sim-banner">
      <Info size={16} aria-hidden="true" />
      <span>{t('simulationBanner')}</span>
    </div>
  );
}
