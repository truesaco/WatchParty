// Small pure helpers for the screens. No network, no secrets.
import { dayKey, type Locale } from '../lib/time';

/** D21.2: a website link renders only for http: or https: URLs (never javascript:, data:, and so on). */
export function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Google Maps directions link for a venue (docs/09 section 2). */
export function directionsHref(address: string, city: string): string {
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(`${address}, ${city}, FL`);
}

/** Adds whole days to a "YYYY-MM-DD" key (calendar arithmetic at noon UTC, so DST never matters). */
export function addDays(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayKeyET(now: Date = new Date()): string {
  return dayKey(now);
}

const shortDay = new Map<string, Intl.DateTimeFormat>();

/** "Sun, Dec 13" for an Eastern day key. Today and tomorrow are labelled by the caller. */
export function shortDayLabel(key: string, lang: Locale): string {
  const loc = lang === 'es-US' ? 'es-US' : 'en-US';
  let f = shortDay.get(loc);
  if (!f) {
    f = new Intl.DateTimeFormat(loc, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
    shortDay.set(loc, f);
  }
  return f.format(new Date(`${key}T12:00:00Z`));
}

export function initials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name && name.trim()) || (email ?? '').split('@')[0] || '?';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : source.slice(0, 2);
  return letters.toUpperCase();
}

export const SOUTH_FLORIDA_CITIES = [
  'Miami', 'Miami Beach', 'Miami Gardens', 'Hialeah', 'Coral Gables', 'Doral', 'Homestead', 'Kendall', 'Aventura',
  'Fort Lauderdale', 'Hollywood', 'Pembroke Pines', 'Miramar', 'Weston', 'Davie', 'Plantation', 'Sunrise',
  'Pompano Beach', 'Boca Raton', 'Delray Beach', 'West Palm Beach',
];
