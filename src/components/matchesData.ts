// GET /api/matches (CDN-cached, D13), shared by Home, Match and Owner so the list is fetched once.
import { useCallback, useEffect, useState } from 'preact/hooks';

export interface Match {
  id: string;
  league_id: string | null;
  league_name: string;
  home_team: string;
  away_team: string;
  home_badge: string | null;
  away_badge: string | null;
  kickoff_utc: string;
  status: string;
  postponed: boolean;
  source: string;
}

interface Payload {
  matches: Match[];
  updated_at: string;
}

const TTL_MS = 5 * 60_000;
let cache: { data: Payload; at: number } | null = null;
let inflight: Promise<Payload> | null = null;

export function invalidateMatches(): void {
  cache = null;
}

async function loadMatches(force: boolean): Promise<Payload> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch('/api/matches?days=14', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`matches ${res.status}`);
      const json = (await res.json()) as Partial<Payload>;
      if (!Array.isArray(json.matches)) throw new Error('matches shape');
      const data: Payload = { matches: json.matches, updated_at: json.updated_at ?? new Date().toISOString() };
      cache = { data, at: Date.now() };
      return data;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export interface MatchesState {
  status: 'loading' | 'ok' | 'error';
  matches: Match[];
  updatedAt: string | null;
  reload: () => void;
}

export function useMatches(): MatchesState {
  const [state, setState] = useState<Omit<MatchesState, 'reload'>>(() =>
    cache ? { status: 'ok', matches: cache.data.matches, updatedAt: cache.data.updated_at } : { status: 'loading', matches: [], updatedAt: null },
  );
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    const force = nonce > 0;
    if (force) setState((s) => ({ ...s, status: 'loading' }));
    loadMatches(force).then(
      (d) => live && setState({ status: 'ok', matches: d.matches, updatedAt: d.updated_at }),
      () => live && setState((s) => ({ ...s, status: 'error' })),
    );
    return () => {
      live = false;
    };
  }, [nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}
