import { LocationProvider } from 'preact-iso';
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }));
const { default: Home } = await import('../../src/routes/home');
const { invalidateMatches } = await import('../../src/components/matchesData');

const base = { status: 'NS', postponed: false, source: 'thesportsdb', home_badge: null, away_badge: null };
const MATCHES = [
  { ...base, id: '1', league_id: '4328', league_name: 'English Premier League', home_team: 'Arsenal', away_team: 'Chelsea', kickoff_utc: '2027-03-06T20:00:00.000Z' },
  // 8:30 PM ET on Mar 6 even though the UTC date is Mar 7: must stay in the same Eastern day
  { ...base, id: '2', league_id: '4328', league_name: 'English Premier League', home_team: 'Leeds', away_team: 'Spurs', kickoff_utc: '2027-03-07T01:30:00.000Z' },
  { ...base, id: '3', league_id: '4328', league_name: 'English Premier League', home_team: 'Everton', away_team: 'Fulham', kickoff_utc: '2027-03-07T18:00:00.000Z' },
  { ...base, id: '4', league_id: '4346', league_name: 'American Major League Soccer', home_team: 'Inter Miami', away_team: 'Orlando City', kickoff_utc: '2027-03-06T23:00:00.000Z' },
];

beforeEach(() => {
  invalidateMatches();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ matches: MATCHES, updated_at: '2027-03-01T14:12:00.000Z' }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Home', () => {
  it('groups by league, then by Eastern day, with ET labels', async () => {
    render(
      <LocationProvider>
        <Home />
      </LocationProvider>,
    );
    await screen.findByRole('heading', { level: 2, name: 'English Premier League' });
    const leagues = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(leagues).toEqual(['English Premier League', 'American Major League Soccer']);

    const epl = screen.getByRole('region', { name: 'English Premier League' });
    const days = Array.from(epl.querySelectorAll('h3')).map((h) => h.textContent);
    expect(days).toEqual(['Sat, Mar 6', 'Sun, Mar 7']);
    expect(epl.querySelectorAll('ul')[0]!.querySelectorAll('li').length).toBe(2); // Arsenal + Leeds share an ET day

    expect(screen.getByText('3:00 PM ET')).toBeTruthy();
    expect(screen.getByText('8:30 PM ET')).toBeTruthy();
    expect(document.querySelector('time')!.getAttribute('datetime')).toBe('2027-03-06T20:00:00.000Z');
    expect(screen.getByRole('link', { name: 'Find bars for Arsenal vs Chelsea, Sat, Mar 6 3:00 PM ET' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the error state with a retry button when the API fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502 })));
    render(
      <LocationProvider>
        <Home />
      </LocationProvider>,
    );
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
