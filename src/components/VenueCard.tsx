import { formatMiles } from '../lib/geo';
import { t, useLang } from '../lib/i18n';
import { DemoBadge, FeaturedBadge, SoundPill } from './Badges';
import { directionsHref, isHttpUrl } from './format';

export interface VenueRow {
  venue_id: string;
  name: string;
  address: string;
  city: string;
  phone: string | null;
  website: string | null;
  is_demo: boolean;
  featured: boolean;
  sound_on: boolean;
  special: string | null;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** Reading order: name, Featured, Demo, address, sound, special, Directions, Call, Website. All user content is text. */
export function VenueCard({ v, miles }: { v: VenueRow; miles?: number | null }) {
  const lang = useLang();
  return (
    <li>
      <article class={`venue-card${v.featured ? ' venue-card--featured' : ''}`}>
        <div class="venue-card__head">
          <h3 class="venue-card__name">{v.name}</h3>
          {v.featured && <FeaturedBadge />}
          {v.is_demo && <DemoBadge />}
        </div>
        <address class="venue-card__address">
          {v.address}, {v.city}
        </address>
        {miles != null && <p class="venue-card__distance">{formatMiles(miles, lang)}</p>}
        <p>
          <SoundPill on={v.sound_on} />
        </p>
        {v.special && (
          <p class="venue-card__special">
            <strong>{t('venue.special')}</strong>: {v.special}
          </p>
        )}
        <div class="venue-card__actions">
          <a
            class="btn btn--primary"
            href={directionsHref(v.address, v.city)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('venue.directions.label', { name: v.name })}
          >
            {t('venue.directions')}
          </a>
          {v.phone && (
            <a class="btn btn--secondary" href={`tel:${v.phone.replace(/[^\d+]/g, '')}`} aria-label={t('venue.call.label', { name: v.name })}>
              {t('venue.call')}
            </a>
          )}
          {isHttpUrl(v.website) && (
            <a
              class="btn btn--secondary"
              href={v.website}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('venue.website.label', { name: v.name })}
            >
              {t('venue.website')}
            </a>
          )}
        </div>
      </article>
    </li>
  );
}
