import { CircleCheck, Clock3, WifiOff } from 'lucide-react';
import { useI18n } from '../i18n.js';

export default function FreshnessChip({ freshness }) {
  const { t } = useI18n();
  const { state, ageSeconds } = freshness;
  const Icon =
    state === 'Fresh' ? CircleCheck : state === 'Delayed' ? Clock3 : WifiOff;
  const copy =
    ageSeconds === null
      ? t('unknownAge')
      : state === 'Fresh'
        ? t('liveAgo', { seconds: ageSeconds })
        : state === 'Delayed'
          ? t('delayedAgo', { seconds: ageSeconds })
          : t('noSignalAgo', { minutes: Math.floor(ageSeconds / 60) });
  return (
    <span className={`freshness-chip ${state.toLowerCase()}`}>
      <Icon size={16} aria-hidden="true" />
      <span>{copy}</span>
    </span>
  );
}
