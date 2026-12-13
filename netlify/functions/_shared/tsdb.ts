// TheSportsDB integration: league config, paced client, round strategy, normalization, dedupe.
// Server only (Netlify Functions). Never import this from browser code and never call the API from tests:
// tests inject `fetch`, `sleep` and `now` (docs/02-thesportsdb.md, D7).
import { LEAGUES, type League } from '../../../src/lib/leagues';

// ---------- configuration ----------

export const TSDB_BASE = 'https://www.thesportsdb.com/api/v1/json';
/** D7: free key allows ~30 calls/min. Start-to-start gap between calls. */
export const MIN_GAP_MS = 2100;
/** Hard cap per refresh run (doc 02 section 2 estimates ~36 at most). */
export const MAX_CALLS_PER_REFRESH = 40;
/** Wait after an HTTP 429 before one retry. */
export const BACKOFF_429_MS = 60_000;
export const FETCH_TIMEOUT_MS = 15_000;
export const ET = 'America/New_York';
export const BADGE_HOST = 'r2.thesportsdb.com';

export interface LeagueConfig extends League {
  /** Reference only. The refresh always uses the `strSeason` returned by eventsnextleague (never hard-code it). */
  seasonFormat: string;
}

export const LEAGUE_CONFIG: readonly LeagueConfig[] = LEAGUES.map((l) => ({
  ...l,
  seasonFormat: { '4346': '2026-2027', '4688': '2026', '4562': '2026' }[l.id] ?? '2026-2027',
}));

/** Tracked national / key teams, asked with eventsnext (1 event or null each). Ids verified 2026-12-12. */
export const TRACKED_TEAMS: readonly { id: string; name: string }[] = [
  { id: '136162', name: 'Peru' },
  { id: '137699', name: 'Inter Miami' },
];

/** Leagues accepted from team-based calls only (a Peru qualifier is still a Peru match). */
export const EXTRA_LEAGUE_IDS: ReadonlySet<string> = new Set(['4429', '4499', '5515', '4481']);

// ---------- types ----------

export interface MatchRow {
  id: string; // 'tsdb:<idEvent>'
  source: 'thesportsdb';
  league_id: string;
  league_name: string;
  season: string | null;
  round: number | null;
  home_team: string;
  away_team: string;
  home_badge: string | null;
  away_badge: string | null;
  kickoff_utc: string; // ISO with Z
  status: string;
  postponed: boolean;
  stadium: string | null;
}

export interface TsdbDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** Defaults to '123'. */
  key?: string;
  maxCalls?: number;
  /** Optional hook for raw responses (Netlify Blobs cache); errors in it are ignored. */
  onRaw?: (path: string, json: unknown) => void | Promise<void>;
}

export type TsdbErrorKind = 'http' | 'non-json' | 'rate-limit' | 'budget' | 'network';
export class TsdbError extends Error {
  constructor(message: string, public readonly kind: TsdbErrorKind) {
    super(message);
    this.name = 'TsdbError';
  }
}

type Payload = { events?: unknown; results?: unknown } | null;

// ---------- Eastern time helpers (no manual offsets) ----------

export function etDateKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ET }).format(d); // YYYY-MM-DD
}

/** The next `n` Eastern calendar dates starting today (calendar arithmetic, so DST days are safe). */
export function nextEtDates(now: Date, n: number): string[] {
  const [y, m, d] = etDateKey(now).split('-').map(Number) as [number, number, number];
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}

// ---------- client ----------

export function createTsdbClient(deps: TsdbDeps) {
  const key = deps.key?.trim() || '123';
  const maxCalls = deps.maxCalls ?? MAX_CALLS_PER_REFRESH;
  const callLog: { path: string; at: number }[] = [];
  let lastStart = -Infinity;

  async function pace(): Promise<void> {
    while (deps.now() < lastStart + MIN_GAP_MS) {
      await deps.sleep(Math.max(1, lastStart + MIN_GAP_MS - deps.now()));
    }
  }

  async function call(path: string): Promise<Payload> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (callLog.length >= maxCalls) throw new TsdbError(`call budget of ${maxCalls} reached`, 'budget');
      await pace();
      lastStart = deps.now();
      callLog.push({ path, at: lastStart });

      let res: Response;
      try {
        res = await deps.fetch(`${TSDB_BASE}/${key}/${path}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      } catch {
        throw new TsdbError(`network error on ${path}`, 'network');
      }
      if (res.status === 429) {
        if (attempt === 0) {
          await deps.sleep(BACKOFF_429_MS);
          continue;
        }
        throw new TsdbError(`429 on ${path}`, 'rate-limit');
      }
      if (!res.ok) throw new TsdbError(`HTTP ${res.status} on ${path}`, 'http');

      let json: unknown;
      try {
        json = JSON.parse(await res.text());
      } catch {
        throw new TsdbError(`non-JSON response on ${path}`, 'non-json');
      }
      if (json !== null && typeof json !== 'object') throw new TsdbError(`unexpected payload on ${path}`, 'non-json');
      if (deps.onRaw) {
        try {
          await deps.onRaw(path, json);
        } catch {
          /* raw cache is best effort */
        }
      }
      return json as Payload;
    }
    throw new TsdbError(`429 on ${path}`, 'rate-limit');
  }

  return { call, callLog, get calls() { return callLog.length; } };
}
export type TsdbClient = ReturnType<typeof createTsdbClient>;

/** `{events: null}`, `{results: [...]}` (eventslast) and null all collapse to an array. */
export function eventsOf(payload: Payload): unknown[] {
  const list = payload?.events ?? payload?.results;
  return Array.isArray(list) ? list : [];
}

// ---------- normalization ----------

const str = (v: unknown): string | null => {
  if (typeof v === 'number') return String(v);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
};

export const MAX_TEXT_LEN = 200;
const cut = (v: string | null): string | null => (v === null ? null : v.slice(0, MAX_TEXT_LEN));

/** Only https images on r2.thesportsdb.com (CSP img-src, no tracking hosts). */
export function safeBadge(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname === BADGE_HOST ? u.toString() : null;
  } catch {
    return null;
  }
}

/** strTimestamp is UTC without a Z. Returns ISO with Z, or null if unusable. */
export function parseKickoff(ts: unknown): string | null {
  const s = str(ts);
  if (!s) return null;
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z');
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface NormalizeOptions {
  /** Extra league ids accepted besides the configured ones (team-based calls). */
  extraLeagueIds?: ReadonlySet<string>;
}

export function normalizeEvent(e: unknown, opts: NormalizeOptions = {}): MatchRow | null {
  if (!e || typeof e !== 'object') return null;
  const ev = e as Record<string, unknown>;
  const idEvent = str(ev.idEvent);
  const leagueId = str(ev.idLeague);
  const home = cut(str(ev.strHomeTeam));
  const away = cut(str(ev.strAwayTeam));
  const kickoff = parseKickoff(ev.strTimestamp);
  if (!idEvent || !leagueId || !home || !away || !kickoff) return null;

  const configured = LEAGUES.find((l) => l.id === leagueId);
  if (!configured && !opts.extraLeagueIds?.has(leagueId)) return null;

  const round = Number.parseInt(str(ev.intRound) ?? '', 10);
  return {
    id: `tsdb:${idEvent}`,
    source: 'thesportsdb',
    league_id: leagueId,
    league_name: cut(str(ev.strLeague)) ?? configured?.name ?? leagueId,
    season: str(ev.strSeason),
    round: Number.isFinite(round) && round > 0 ? round : null, // "0" = playoffs / friendlies
    home_team: home,
    away_team: away,
    home_badge: safeBadge(ev.strHomeTeamBadge),
    away_badge: safeBadge(ev.strAwayTeamBadge),
    kickoff_utc: kickoff,
    status: str(ev.strStatus) ?? 'NS',
    postponed: str(ev.strPostponed)?.toLowerCase() === 'yes',
    stadium: cut(str(ev.strVenue)),
  };
}

/** One row per id; a later row wins (it comes from a more specific or newer call). */
export function dedupeRows(rows: readonly MatchRow[]): MatchRow[] {
  const byId = new Map<string, MatchRow>();
  for (const r of rows) byId.set(r.id, r);
  return [...byId.values()];
}

// ---------- round strategy ----------

export interface LeagueFetch {
  events: unknown[];
  mode: 'rounds' | 'days' | 'off-season';
}

/**
 * eventsnextleague -> strSeason + intRound.
 *  - intRound > 0 : eventsround N and N+1 with that strSeason.
 *  - intRound 0 / missing (or no season): eventsday for the next 7 Eastern dates (3 events max each).
 *  - events null : off-season, nothing.
 */
export async function fetchLeagueEvents(client: TsdbClient, leagueId: string, now: Date): Promise<LeagueFetch> {
  const next = eventsOf(await client.call(`eventsnextleague.php?id=${encodeURIComponent(leagueId)}`))[0] as
    | Record<string, unknown>
    | undefined;
  if (!next) return { events: [], mode: 'off-season' };

  const events: unknown[] = [next];
  const round = Number.parseInt(str(next.intRound) ?? '', 10);
  const season = str(next.strSeason);

  if (Number.isFinite(round) && round > 0 && season) {
    for (const r of [round, round + 1]) {
      const path = `eventsround.php?id=${encodeURIComponent(leagueId)}&r=${r}&s=${encodeURIComponent(season)}`;
      events.push(...eventsOf(await client.call(path)));
    }
    return { events, mode: 'rounds' };
  }

  for (const d of nextEtDates(now, 7)) {
    events.push(...eventsOf(await client.call(`eventsday.php?d=${d}&l=${encodeURIComponent(leagueId)}`)));
  }
  return { events, mode: 'days' };
}

export interface RefreshResult {
  rows: MatchRow[];
  calls: number;
  errors: string[];
  leagues: { id: string; mode: LeagueFetch['mode'] | 'error'; rows: number }[];
}

/**
 * Whole refresh: every configured league, then the tracked teams. A failing league is skipped and the
 * old rows stay in the database (we never delete). A 429 after the retry, or the call cap, stops the run.
 */
export async function refreshMatches(deps: TsdbDeps): Promise<RefreshResult> {
  const client = createTsdbClient(deps);
  const now = new Date(deps.now());
  const rows: MatchRow[] = [];
  const errors: string[] = [];
  const leagues: RefreshResult['leagues'] = [];
  let stop = false;

  const guard = (label: string, err: unknown): void => {
    const e = err instanceof TsdbError ? err : new TsdbError(String(err), 'network');
    errors.push(`${label}: ${e.kind}: ${e.message}`);
    if (e.kind === 'rate-limit' || e.kind === 'budget') stop = true;
  };

  for (const league of LEAGUES) {
    if (stop) break;
    try {
      const { events, mode } = await fetchLeagueEvents(client, league.id, now);
      const got = events.map((e) => normalizeEvent(e)).filter((r): r is MatchRow => r !== null);
      rows.push(...got);
      leagues.push({ id: league.id, mode, rows: got.length });
    } catch (err) {
      leagues.push({ id: league.id, mode: 'error', rows: 0 });
      guard(`league ${league.id}`, err);
    }
  }

  for (const team of TRACKED_TEAMS) {
    if (stop) break;
    try {
      const events = eventsOf(await client.call(`eventsnext.php?id=${encodeURIComponent(team.id)}`));
      rows.push(...events.map((e) => normalizeEvent(e, { extraLeagueIds: EXTRA_LEAGUE_IDS })).filter((r): r is MatchRow => r !== null));
    } catch (err) {
      guard(`team ${team.id}`, err);
    }
  }

  return { rows: dedupeRows(rows), calls: client.calls, errors, leagues };
}
