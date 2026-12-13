import { describe, expect, it } from 'vitest';
import { easternToUtc } from '../../src/components/easternInput';

describe('easternToUtc', () => {
  it('uses -5h in winter (EST)', () => {
    expect(easternToUtc('2026-12-13', '09:00')).toBe('2026-12-13T14:00:00.000Z');
  });
  it('uses -4h in summer (EDT)', () => {
    expect(easternToUtc('2026-07-04', '20:30')).toBe('2026-07-05T00:30:00.000Z');
  });
  it('switches at the DST boundary (2027-03-14 02:00 EST -> 03:00 EDT)', () => {
    expect(easternToUtc('2027-03-14', '01:59')).toBe('2027-03-14T06:59:00.000Z');
    expect(easternToUtc('2027-03-14', '03:00')).toBe('2027-03-14T07:00:00.000Z');
    expect(easternToUtc('2027-03-14', '02:30')).toBeNull(); // does not exist
  });
  it('resolves the repeated hour in November to the first one (EDT)', () => {
    expect(easternToUtc('2026-11-01', '01:30')).toBe('2026-11-01T05:30:00.000Z');
    expect(easternToUtc('2026-11-01', '02:30')).toBe('2026-11-01T07:30:00.000Z');
  });
  it('rejects malformed or impossible input', () => {
    expect(easternToUtc('', '09:00')).toBeNull();
    expect(easternToUtc('2026-12-13', '')).toBeNull();
    expect(easternToUtc('2026-02-31', '09:00')).toBeNull();
    expect(easternToUtc('2026-12-13', '25:00')).toBeNull();
  });
});
