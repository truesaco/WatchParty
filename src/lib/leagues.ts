// Browser-safe league list. No API calls and no secrets: only ids and labels.
// This is the single source of truth for league ids. `netlify/functions/_shared/tsdb.ts` imports it
// (season formats and tracked teams live there because only the refresh needs them).
// Ids and names: docs/02-thesportsdb.md section 1 ("IDs confirmed").

export interface League {
  /** TheSportsDB idLeague (also `matches.league_id`). */
  id: string;
  /** Display name. */
  name: string;
  /** Short label for chips and tabs. */
  shortName: string;
  /** Display order, ascending. */
  order: number;
}

export const LEAGUES: readonly League[] = [
  { id: '4328', name: 'Premier League', shortName: 'EPL', order: 1 },
  { id: '4480', name: 'Champions League', shortName: 'UCL', order: 2 },
  { id: '4335', name: 'La Liga', shortName: 'La Liga', order: 3 },
  { id: '4346', name: 'MLS', shortName: 'MLS', order: 4 },
  { id: '4688', name: 'Liga 1 Peru', shortName: 'Liga 1', order: 5 },
  { id: '4562', name: 'International Friendlies', shortName: 'Friendlies', order: 6 },
];

export const LEAGUE_IDS: readonly string[] = LEAGUES.map((l) => l.id);

export function isLeagueId(value: unknown): value is string {
  return typeof value === 'string' && LEAGUE_IDS.includes(value);
}

export function leagueById(id: string | null | undefined): League | undefined {
  return LEAGUES.find((l) => l.id === id);
}

/** Leagues sorted for display (a copy; LEAGUES itself is already in display order). */
export function leaguesByOrder(): League[] {
  return [...LEAGUES].sort((a, b) => a.order - b.order);
}
