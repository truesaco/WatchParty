// "Near me" helpers (D25). The fan's position exists only in the caller's component state: it is never stored,
// logged, put in a URL or sent anywhere. Distance is computed here in the browser.
import type { Locale } from './time';

export interface Coords {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_MILES = 3958.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in miles (haversine). */
export function haversineMiles(a: Coords, b: Coords): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "2.3 mi". One decimal under 10 miles, whole miles above. */
export function formatMiles(miles: number, lang: Locale = 'en'): string {
  const digits = miles < 10 ? 1 : 0;
  const n = new Intl.NumberFormat(lang === 'es-US' ? 'es-US' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(miles);
  return `${n} mi`;
}

export type GeoFailure = 'denied' | 'unavailable' | 'timeout';
export type GeoResult = { ok: true; coords: Coords } | { ok: false; reason: GeoFailure };

/** One-shot position read (no watchPosition). Call it only from a tap handler. */
export function getPosition(timeoutMs = 10_000): Promise<GeoResult> {
  return new Promise((resolve) => {
    const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation;
    if (!geo) return resolve({ ok: false, reason: 'unavailable' });
    try {
      geo.getCurrentPosition(
        (p) => resolve({ ok: true, coords: { lat: p.coords.latitude, lng: p.coords.longitude } }),
        (e) => resolve({ ok: false, reason: e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable' }),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 300_000 },
      );
    } catch {
      resolve({ ok: false, reason: 'unavailable' });
    }
  });
}

interface Located {
  venue_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
}

/** Adds `miles` (null without coordinates) and sorts: nearest first, venues without coordinates last, then by name. */
export function sortByDistance<T extends Located>(venues: T[], from: Coords): Array<T & { miles: number | null }> {
  return venues
    .map((v) => ({
      ...v,
      miles: v.latitude == null || v.longitude == null ? null : haversineMiles(from, { lat: v.latitude, lng: v.longitude }),
    }))
    .sort((a, b) => {
      if (a.miles == null && b.miles == null) return a.name.localeCompare(b.name);
      if (a.miles == null) return 1;
      if (b.miles == null) return -1;
      return a.miles - b.miles || a.name.localeCompare(b.name);
    });
}
