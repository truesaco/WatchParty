// D25 geo helpers: distance, formatting, ordering and the getCurrentPosition adapter (all mocked, no real location).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMiles, getPosition, haversineMiles, sortByDistance } from '../../src/lib/geo';

const BRICKELL = { lat: 25.7617, lng: -80.1918 };
const LAS_OLAS = { lat: 26.119, lng: -80.1437 };

describe('haversineMiles', () => {
  it('is 0 for the same point and symmetric', () => {
    expect(haversineMiles(BRICKELL, BRICKELL)).toBe(0);
    expect(haversineMiles(BRICKELL, LAS_OLAS)).toBeCloseTo(haversineMiles(LAS_OLAS, BRICKELL), 9);
  });
  it('Miami to Fort Lauderdale is about 25 miles', () => {
    expect(haversineMiles(BRICKELL, LAS_OLAS)).toBeGreaterThan(24);
    expect(haversineMiles(BRICKELL, LAS_OLAS)).toBeLessThan(27);
  });
  it('one degree of latitude is about 69 miles', () => {
    expect(haversineMiles({ lat: 25, lng: -80 }, { lat: 26, lng: -80 })).toBeCloseTo(69.09, 1);
  });
});

describe('formatMiles', () => {
  it('uses one decimal under 10 miles and whole miles above', () => {
    expect(formatMiles(2.34)).toBe('2.3 mi');
    expect(formatMiles(0)).toBe('0.0 mi');
    expect(formatMiles(24.6)).toBe('25 mi');
    expect(formatMiles(2.34, 'es-US')).toBe('2.3 mi');
  });
});

describe('sortByDistance', () => {
  const v = (venue_id: string, name: string, latitude: number | null, longitude: number | null) => ({ venue_id, name, latitude, longitude });
  it('nearest first, no coordinates last (then by name), Featured gets no priority', () => {
    const out = sortByDistance(
      [v('a', 'Zed', null, null), v('b', 'Far', LAS_OLAS.lat, LAS_OLAS.lng), v('c', 'Near', 25.77, -80.19), v('d', 'Alpha', null, null)],
      BRICKELL,
    );
    expect(out.map((x) => x.venue_id)).toEqual(['c', 'b', 'd', 'a']);
    expect(out[0].miles).toBeLessThan(1);
    expect(out[2].miles).toBeNull();
  });
});

describe('getPosition', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (geolocation: unknown) => vi.stubGlobal('navigator', { geolocation });

  it('resolves coordinates with a timeout and a cached-position allowance', async () => {
    const get = vi.fn((ok: (p: unknown) => void, _err?: unknown, _opts?: unknown) => ok({ coords: { latitude: 25.1, longitude: -80.2 } }));
    stub({ getCurrentPosition: get });
    expect(await getPosition()).toEqual({ ok: true, coords: { lat: 25.1, lng: -80.2 } });
    expect(get.mock.calls[0][2]).toMatchObject({ timeout: 10_000, enableHighAccuracy: false });
  });
  it('maps the error codes', async () => {
    for (const [code, reason] of [[1, 'denied'], [2, 'unavailable'], [3, 'timeout']] as const) {
      stub({ getCurrentPosition: (_ok: unknown, err: (e: { code: number }) => void) => err({ code }) });
      expect(await getPosition()).toEqual({ ok: false, reason });
    }
  });
  it('is unavailable without the API, and never calls watchPosition', async () => {
    stub(undefined);
    expect(await getPosition()).toEqual({ ok: false, reason: 'unavailable' });
    const watch = vi.fn();
    stub({ getCurrentPosition: (_ok: unknown, err: (e: { code: number }) => void) => err({ code: 2 }), watchPosition: watch });
    await getPosition();
    expect(watch).not.toHaveBeenCalled();
  });
});

describe('parseCoordinate (owner fallback)', () => {
  it('accepts dot decimals inside the range and rejects the rest', async () => {
    const { parseCoordinate } = await import('../../src/lib/geocode');
    expect(parseCoordinate('25.7617', 24, 31)).toBe(25.7617);
    expect(parseCoordinate(' -80.19 ', -88, -79.5)).toBe(-80.19);
    for (const bad of ['', 'abc', '25,76', '40.7', '-70', '1e1', '25.']) expect(parseCoordinate(bad, 24, 31)).toBeNull();
  });
});
