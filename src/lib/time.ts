// Times are stored in UTC and shown in America/New_York (doc 02). Intl only, never manual offsets.
export const TIME_ZONE = 'America/New_York';

export type Locale = 'en' | 'es-US';

const intlLocale = (lang: Locale): string => (lang === 'es-US' ? 'es-US' : 'en-US');
const toDate = (d: string | Date): Date => (typeof d === 'string' ? new Date(d) : d);

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = locale + JSON.stringify(opts);
  let f = fmtCache.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    fmtCache.set(k, f);
  }
  return f;
}

/** "Sat, Dec 13, 3:00 PM" (en) / "sáb, 13 dic, 3:00 p.m." (es-US), in Eastern time. */
export function formatKickoff(iso: string | Date, lang: Locale = 'en'): string {
  return fmt(intlLocale(lang), {
    timeZone: TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(toDate(iso));
}

/** Time only, e.g. "3:00 PM", in Eastern time. */
export function formatTime(iso: string | Date, lang: Locale = 'en'): string {
  return fmt(intlLocale(lang), { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' }).format(toDate(iso));
}

/** The Eastern calendar day of an instant, as "YYYY-MM-DD". */
export function dayKey(iso: string | Date): string {
  const parts = fmt('en-US', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
    toDate(iso),
  );
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Day heading for a dayKey, e.g. "Saturday, December 13" / "sábado, 13 de diciembre". */
export function formatDayHeading(key: string, lang: Locale = 'en'): string {
  // Noon UTC of that calendar date, formatted in UTC: the same date in every zone.
  const d = new Date(`${key}T12:00:00Z`);
  return fmt(intlLocale(lang), { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(d);
}

export interface DayGroup<T> {
  day: string;
  items: T[];
}

/** Sorts by kickoff and groups by Eastern calendar day. */
export function groupByDay<T>(items: readonly T[], kickoff: (item: T) => string): DayGroup<T>[] {
  const sorted = [...items].sort((a, b) => Date.parse(kickoff(a)) - Date.parse(kickoff(b)));
  const groups: DayGroup<T>[] = [];
  for (const item of sorted) {
    const day = dayKey(kickoff(item));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}
