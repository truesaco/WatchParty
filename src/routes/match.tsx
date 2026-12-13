// "/match/:id" Match header, city filter and the bars showing it (docs/09 section 2). Venues come straight from
// supabase.rpc('venues_for_match') (D15), never cached. Only after a "Near me" tap (D25) are they re-sorted by
// distance in the browser; the position lives in this component's state and goes nowhere.
import { useLocation } from 'preact-iso';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TeamBadge } from '../components/Badges';
import { type Match, useMatches } from '../components/matchesData';
import { useOnline } from '../components/online';
import { Page } from '../components/Page';
import { RetryButton, SkeletonList, StateBox } from '../components/States';
import { VenueCard, type VenueRow } from '../components/VenueCard';
import { type Coords, getPosition, sortByDistance } from '../lib/geo';
import { t, useLang } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { formatKickoff } from '../lib/time';

const MATCH_COLUMNS = 'id,league_id,league_name,home_team,away_team,home_badge,away_badge,kickoff_utc,status,postponed,source';

type VenueState = { status: 'loading' } | { status: 'error' } | { status: 'ok'; venues: VenueRow[] };

function useMatch(id: string): { match: Match | null; loading: boolean } {
  const list = useMatches();
  const found = list.matches.find((m) => m.id === id) ?? null;
  const [fallback, setFallback] = useState<{ id: string; match: Match | null } | null>(null);

  useEffect(() => {
    if (found || list.status === 'loading' || fallback?.id === id) return;
    let live = true;
    supabase
      .from('matches')
      .select(MATCH_COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .then(
        ({ data }) => live && setFallback({ id, match: (data as Match | null) ?? null }),
        () => live && setFallback({ id, match: null }),
      );
    return () => {
      live = false;
    };
  }, [id, found, list.status]);

  if (found) return { match: found, loading: false };
  if (list.status === 'loading' || fallback?.id !== id) return { match: null, loading: true };
  return { match: fallback.match, loading: false };
}

export default function MatchPage({ id }: { id: string }) {
  const lang = useLang();
  const { query, route } = useLocation();
  const online = useOnline();
  const { match, loading } = useMatch(id);
  const city = query.city ?? '';
  const [cities, setCities] = useState<string[]>([]);
  const [venues, setVenues] = useState<VenueState>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const [near, setNear] = useState<'off' | 'loading' | 'on' | 'denied' | 'unavailable'>('off');
  const [pos, setPos] = useState<Coords | null>(null);
  const nearTap = useRef(0);

  async function toggleNear() {
    const tap = ++nearTap.current;
    if (near === 'on' || near === 'loading') {
      setPos(null);
      setNear('off');
      return;
    }
    setNear('loading'); // the browser asks for permission here, and only here
    const r = await getPosition();
    if (tap !== nearTap.current) return;
    if (r.ok) {
      setPos(r.coords);
      setNear('on');
    } else {
      setPos(null);
      setNear(r.reason === 'denied' ? 'denied' : 'unavailable');
    }
  }

  useEffect(() => {
    let live = true;
    supabase.rpc('venue_cities').then(
      ({ data }) => live && setCities(((data ?? []) as Array<{ city: string }>).map((r) => r.city)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    setVenues({ status: 'loading' });
    supabase.rpc('venues_for_match', { p_match: id, p_city: city || null }).then(
      ({ data, error }) => {
        if (!live) return;
        setVenues(error ? { status: 'error' } : { status: 'ok', venues: (data ?? []) as VenueRow[] });
      },
      () => live && setVenues({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [id, city, nonce]);

  function setCity(next: string) {
    const q = new URLSearchParams(query);
    if (next) q.set('city', next);
    else q.delete('city');
    const s = q.toString();
    route(`/match/${encodeURIComponent(id)}${s ? `?${s}` : ''}`, true);
  }

  if (!match && !loading) {
    return (
      <Page title={t('match.notFound.title')}>
        <StateBox kind="empty" title={t('match.notFound.title')} body={t('match.notFound.body')}>
          <a class="btn btn--primary" href="/">
            {t('notFound.btn')}
          </a>
        </StateBox>
      </Page>
    );
  }

  const title = match ? t('match.title', { home: match.home_team, away: match.away_team }) : t('common.loading');
  const back = query.league ? `/?league=${encodeURIComponent(query.league)}` : '/';
  const cityOptions = city && !cities.includes(city) ? [...cities, city] : cities;
  const rows = venues.status === 'ok' ? venues.venues : [];
  const list = useMemo(
    () => (pos ? sortByDistance(rows, pos) : rows.map((v) => ({ ...v, miles: null as number | null }))),
    [venues, pos],
  );
  const count = list.length;

  return (
    <Page
      title={title}
      h1={
        match ? (
          <span class="stack">
            <span class="row">
              <TeamBadge src={match.home_badge} name={match.home_team} />
              <span>{match.home_team}</span>
              <span class="muted">{t('home.vs')}</span>
              <TeamBadge src={match.away_badge} name={match.away_team} />
              <span>{match.away_team}</span>
            </span>
          </span>
        ) : undefined
      }
    >
      <a href={back}>{t('match.back')}</a>
      {match ? (
        <p class="stack">
          <span class="muted">{match.league_name}</span>
          {match.postponed ? (
            <span class="row">
              <span class="badge">{t('home.postponed')}</span>
              <span>{t('home.tbc')}</span>
            </span>
          ) : (
            <time datetime={match.kickoff_utc}>
              {t('time.et', { time: formatKickoff(match.kickoff_utc, lang) })}
            </time>
          )}
        </p>
      ) : (
        <div class="skeleton skeleton--line" aria-hidden="true" />
      )}

      <h2 class="title">{t('match.barsTitle')}</h2>
      <div class="near-row">
        <div class="field">
          <label class="field__label" for="city">
            {t('match.city.label')}
          </label>
          <select class="select" id="city" value={city} onChange={(e) => setCity((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">{t('match.city.all')}</option>
            {cityOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <button type="button" class="chip" aria-pressed={near === 'on'} aria-busy={near === 'loading'} onClick={toggleNear}>
          {t('match.near.btn')}
        </button>
      </div>
      <p class="footnote" role="status" aria-live="polite" id="near-status">
        {near === 'loading' && t('match.near.loading')}
        {near === 'on' && t('match.near.on')}
        {near === 'denied' && t('match.near.denied')}
        {near === 'unavailable' && t('match.near.unavailable')}
      </p>

      {venues.status === 'loading' && <SkeletonList count={3} />}
      {venues.status === 'error' && (
        <StateBox kind={online ? 'error' : 'offline'} title={online ? t('match.error') : t('match.offline')}>
          <RetryButton onClick={() => setNonce(nonce + 1)} />
        </StateBox>
      )}
      {venues.status === 'ok' && (
        <p class="footnote" role="status">
          {count === 1 ? t('match.count.one') : t('match.count.other', { count })}
        </p>
      )}
      {venues.status === 'ok' && count === 0 && (
        <StateBox
          kind="empty"
          title={city ? t('match.emptyCity', { city }) : t('match.empty.title')}
          body={city ? undefined : t('match.empty.body')}
        >
          {city ? (
            <button type="button" class="btn btn--secondary" onClick={() => setCity('')}>
              {t('match.empty.showAll')}
            </button>
          ) : (
            <a href="/for-bars">{t('match.empty.cta')}</a>
          )}
        </StateBox>
      )}
      {count > 0 && (
        <ul class="venue-list">
          {list.map((v) => (
            <VenueCard key={v.venue_id} v={v} miles={v.miles} />
          ))}
        </ul>
      )}
      {near === 'on' && count > 0 && <p class="footnote">{t('owner.geo.attribution')}</p>}
      {list.some((v) => v.is_demo) && <p class="footnote">{t('venue.demo.note')}</p>}
      {count > 0 && <a href="/for-bars">{t('match.empty.cta')}</a>}
    </Page>
  );
}
