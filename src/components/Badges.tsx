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

/** Team initials for the fallback badge: "Arsenal" -> "ARS", "Real Madrid" -> "RM". */
export function teamInitials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w && !/^(fc|cf|sc|ac|afc|cd|club|de|del|la|el|the|and)$/i.test(w));
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Stable hue per team so the fallback circles look varied but consistent. */
function teamHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
}

/** Team badge image. The team name is printed next to it, so the badge is decoration (alt empty).
 *  Missing or broken image -> the team's initials in a tinted circle, never a blank square. */
export function TeamBadge({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span class="match-card__badge match-card__badge--initials" aria-hidden="true" style={{ '--team-hue': String(teamHue(name)) }}>
        {teamInitials(name)}
      </span>
    );
  }
  return <img class="match-card__badge" src={src} alt="" loading="lazy" width="32" height="32" onError={() => setFailed(true)} />;
}
