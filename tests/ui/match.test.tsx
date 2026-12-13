import { LocationProvider } from 'preact-iso';
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../../src/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
const { default: MatchPage } = await import('../../src/routes/match');
const { invalidateMatches } = await import('../../src/components/matchesData');

const MATCH = { id: 'm1', league_id: '4328', league_name: 'English Premier League', home_team: 'Arsenal', away_team: 'Chelsea', home_badge: null, away_badge: null, kickoff_utc: '2026-12-13T14:00:00.000Z', status: 'NS', postponed: false, source: 'thesportsdb' };
const venue = (o: object) => ({ venue_id: 'x', name: 'Bar', address: '1 Main St', city: 'Miami', phone: null, website: null, is_demo: false, featured: false, sound_on: true, special: null, notes: null, ...o });
const VENUES = [
  venue({ venue_id: 'a', name: 'La Cancha Social (Demo)', is_demo: true, featured: true, special: '2x1 beers <b>now</b>', website: 'javascript:alert(1)', phone: '305-555-0100' }),
  venue({ venue_id: 'b', name: 'Zeta Pub', sound_on: false, website: 'https://zeta.example/' }),
];

beforeEach(() => {
  invalidateMatches();
  rpc.mockImplementation(async (name: string) => (name === 'venue_cities' ? { data: [{ city: 'Miami' }], error: null } : { data: VENUES, error: null }));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ matches: [MATCH], updated_at: '2026-12-13T12:00:00.000Z' }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  rpc.mockReset();
});

describe('Match page', () => {
  it('shows Featured first, the Demo badge, directions and hides a javascript: website', async () => {
    render(
      <LocationProvider>
        <MatchPage id="m1" />
      </LocationProvider>,
    );
    await screen.findByRole('heading', { level: 3, name: 'La Cancha Social (Demo)' });
    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['La Cancha Social (Demo)', 'Zeta Pub']); // server order kept
    expect(screen.getByText('Featured')).toBeTruthy();
    expect(screen.getByText('Demo')).toBeTruthy();
    expect(screen.getByText('Sound on')).toBeTruthy();
    expect(screen.getByText('Sound off')).toBeTruthy();
    expect(await screen.findByText('Sun, Dec 13, 9:00 AM ET')).toBeTruthy();

    const dir = screen.getByRole('link', { name: 'Directions to La Cancha Social (Demo), opens Maps' });
    expect(dir.getAttribute('href')).toBe('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent('1 Main St, Miami, FL'));

    // javascript: website is never rendered as a link; the https one is
    expect(screen.queryByRole('link', { name: 'Website of La Cancha Social (Demo), opens in a new tab' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Website of Zeta Pub, opens in a new tab' }).getAttribute('href')).toBe('https://zeta.example/');
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
    // user content is text, never HTML
    expect(document.querySelector('.venue-card__special b')).toBeNull();
    expect(rpc).toHaveBeenCalledWith('venues_for_match', { p_match: 'm1', p_city: null });
  });
});
