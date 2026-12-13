import { useState } from 'preact/hooks';
import { t } from '../lib/i18n';

export const FeaturedBadge = () => <span class="badge badge--featured">{t('venue.featured')}</span>;
export const DemoBadge = () => <span class="badge badge--demo">{t('venue.demo')}</span>;

/** Sound is always words; the speaker icon is decoration. */
export function SoundPill({ on }: { on: boolean }) {
  return (
    <span class={`sound ${on ? 'sound--on' : 'sound--off'}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M3 9v6h4l5 4V5L7 9H3z" />
        {on ? <path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" /> : <path d="M16 9l5 6m0-6l-5 6" fill="none" stroke="currentColor" stroke-width="2" />}
      </svg>
      {on ? t('venue.sound.on') : t('venue.sound.off')}
    </span>
  );
}

/** Team badge image. The team name is printed next to it, so alt is empty. A broken image disappears. */
export function TeamBadge({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span class="match-card__badge" aria-hidden="true" />;
  return <img class="match-card__badge" src={src} alt="" loading="lazy" width="32" height="32" onError={() => setFailed(true)} />;
}
