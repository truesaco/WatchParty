import { describe, expect, it } from 'vitest';
import { dayKey, formatDayHeading, formatKickoff, formatTime, groupByDay } from '../../src/lib/time';

const norm = (s: string) => s.replace(/\s/g, ' '); // Intl may use U+202F before AM/PM

describe('time.ts (America/New_York)', () => {
  it('formats a winter (EST, UTC-5) kickoff', () => {
    expect(norm(formatKickoff('2026-12-13T20:00:00Z'))).toBe('Sun, Dec 13, 3:00 PM');
    expect(norm(formatTime('2026-12-13T20:00:00Z'))).toBe('3:00 PM');
  });

  it('formats a summer (EDT, UTC-4) kickoff', () => {
    expect(norm(formatKickoff('2026-07-04T23:00:00Z'))).toBe('Sat, Jul 4, 7:00 PM');
  });

  it('handles both sides of the March DST change', () => {
    expect(norm(formatTime('2026-03-08T06:30:00Z'))).toBe('1:30 AM'); // still EST
    expect(norm(formatTime('2026-03-08T07:30:00Z'))).toBe('3:30 AM'); // now EDT
  });

  it('formats in Spanish', () => {
    expect(norm(formatKickoff('2026-12-13T20:00:00Z', 'es-US'))).toMatch(/dom.*13.*dic.*3:00/);
  });

  it('puts the day boundary at midnight Eastern, not UTC', () => {
    expect(dayKey('2026-12-14T04:59:00Z')).toBe('2026-12-13'); // 11:59 PM EST
    expect(dayKey('2026-12-14T05:00:00Z')).toBe('2026-12-14'); // 12:00 AM EST
    expect(dayKey('2026-07-05T03:59:00Z')).toBe('2026-07-04'); // 11:59 PM EDT
    expect(dayKey('2026-07-05T04:00:00Z')).toBe('2026-07-05'); // 12:00 AM EDT
  });

  it('groups by Eastern day in kickoff order', () => {
    const matches = [
      { id: 'c', kickoff_utc: '2026-12-14T15:00:00Z' },
      { id: 'b', kickoff_utc: '2026-12-14T03:00:00Z' }, // 10 PM Dec 13 Eastern
      { id: 'a', kickoff_utc: '2026-12-13T17:30:00Z' },
    ];
    const groups = groupByDay(matches, (m) => m.kickoff_utc);
    expect(groups.map((g) => [g.day, g.items.map((m) => m.id)])).toEqual([
      ['2026-12-13', ['a', 'b']],
      ['2026-12-14', ['c']],
    ]);
  });

  it('formats a day heading without shifting the date', () => {
    expect(formatDayHeading('2026-12-13')).toBe('Sunday, December 13');
  });
});
