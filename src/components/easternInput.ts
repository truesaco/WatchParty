// Turns a wall-clock time typed in Eastern Time (admin "add a match" form) into a UTC instant.
// Uses Intl only (never a fixed offset): tries both Eastern offsets and keeps the one that round-trips.
import { TIME_ZONE } from '../lib/time';

const wallFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function wallClock(ms: number): string {
  const p = wallFmt.formatToParts(new Date(ms));
  const get = (t: Intl.DateTimeFormatPartTypes) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/**
 * `date` "YYYY-MM-DD" and `time` "HH:MM" as Eastern wall time -> UTC ISO string ("...Z"), or null when the
 * input is malformed, not a real date, or does not exist in Eastern Time (the spring-forward gap).
 * A time that happens twice (fall back) resolves to the first one (daylight time).
 */
export function easternToUtc(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const target = `${date}T${time}`;
  const base = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  if (Number.isNaN(base) || new Date(base).toISOString().slice(0, 16) !== target) return null; // e.g. 2026-02-31, 25:00
  const matches = [4, 5].map((h) => base + h * 3_600_000).filter((ms) => wallClock(ms) === target);
  return matches.length ? new Date(Math.min(...matches)).toISOString() : null;
}
