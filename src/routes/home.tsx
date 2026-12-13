// "/" Matches: league chips, grouped by league then Eastern day (docs/09 section 1).
import { useLocation } from 'preact-iso';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { TeamBadge } from '../components/Badges';
import { addDays, shortDayLabel, todayKeyET } from '../components/format';
import { type Match, useMatches } from '../components/matchesData';
import { useOnline } from '../components/online';
import { Page } from '../components/Page';
import { RetryButton, SkeletonList, StateBox } from '../components/States';
import { leagueById } from '../lib/leagues';
import { t, useLang } from '../lib/i18n';
import { formatTime, groupByDay, type Locale } from '../lib/time';

interface LeagueGroup {
  key: string;
  name: string;
  order: number;
  matches: Match[];
}

export function groupByLeague(matches: readonly Match[]): LeagueGroup[] {
  const map = new Map<string, LeagueGroup>();
  for (const m of matches) {
    const key = m.league_id ?? m.league_name;
    let g = map.get(key);
    if (!g) {
      g = { key, name: m.league_name, order: leagueById(m.league_id)?.order ?? 99, matches: [] };
      map.set(key, g);
    }
    g.matches.push(m);
  }
  return [...map.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function dayHeading(key: string, lang: Locale, now = new Date()): string {
  const today = todayKeyET(now);
  if (key === today) return t('time.today');
  if (key === addDays(today, 1)) return t('time.tomorrow');
  return shortDayLabel(key, lang);
}

function MatchCard({ m, lang, day, league }: { m: Match; lang: Locale; day: string; league: string }) {
  const time = formatTime(m.kickoff_utc, lang);
  const href = `/match/${encodeURIComponent(m.id)}${league ? `?league=${encodeURIComponent(league)}` : ''}`;
  return (
    <li>
      <article>
        <a class="match-card" href={href} aria-label={t('home.cardLabel', { home: m.home_team, away: m.away_team, day, time })}>
          <div class="match-card__teams">
            <span class="match-card__team">
              <TeamBadge src={m.home_badge} />
              <span class="match-card__name">{m.home_team}</span>
            </span>
            <span class="match-card__vs" aria-hidden="true">
              {t('home.vs')}
            </span>
            <span class="match-card__team">
              <TeamBadge src={m.away_badge} />
              <span class="match-card__name">{m.away_team}</span>
            </span>
          </div>
          <p class="match-card__time">
            {m.postponed ? (
              t('home.tbc')
            ) : (
              <time datetime={m.kickoff_utc}>{t('time.et', { time })}</time>
            )}
          </p>
          <div class="match-card__tags">
            {m.postponed && <span class="badge">{t('home.postponed')}</span>}
            <span class="badge">{t('home.findBars')} ›</span>
          </div>
        </a>
      </article>
    </li>
  );
}

export default function Home() {
  const lang = useLang();
  const { query, route } = useLocation();
  const { status, matches, updatedAt, reload } = useMatches();
  const online = useOnline();
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());

  const leagues = useMemo(() => groupByLeague(matches), [matches]);
  const selected = leagues.some((l) => l.key === query.league) ? (query.league as string) : '';
  const visible = selected ? leagues.filter((l) => l.key === selected) : leagues;

  useEffect(() => {
    const el = chipRefs.current.get(selected);
    if (!el || typeof el.scrollIntoView !== 'function') return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [selected]);

  function choose(key: string) {
    route(key ? `/?league=${encodeURIComponent(key)}` : '/');
  }

  const chip = (key: string, label: string) => (
    <button
      type="button"
      class="chip"
      key={key}
      aria-pressed={selected === key}
      ref={(el) => {
        if (el) chipRefs.current.set(key, el);
      }}
      onClick={() => choose(key)}
    >
      {label}
    </button>
  );

  const time = updatedAt ? formatTime(updatedAt, lang) : '';

  return (
    <Page title={t('home.title')}>
      <p class="muted">{t('home.subtitle')}</p>
      <div class="chips" role="group" aria-label={t('home.league.label')}>
        {chip('', t('home.league.all'))}
        {leagues.map((l) => chip(l.key, l.name))}
      </div>

      {status === 'loading' && <SkeletonList count={6} label={t('home.loading')} />}

      {status === 'error' && !online && <StateBox kind="offline" title={t('home.offlineNone')}><RetryButton onClick={reload} /></StateBox>}
      {status === 'error' && online && (
        <StateBox kind="error" title={t('common.error')}>
          <RetryButton onClick={reload} />
        </StateBox>
      )}

      {status === 'ok' && time && (
        <p class="footnote" role="status">
          {online ? t('home.updated', { time }) : t('status.offlineUpdated', { time })}
        </p>
      )}

      {status === 'ok' && leagues.length === 0 && <StateBox kind="empty" title={t('home.empty.title')} body={t('home.empty.body')} />}

      {status === 'ok' &&
        visible.map((league) => (
          <section key={league.key} aria-labelledby={`league-${league.key}`} class="stack">
            <h2 class="title" id={`league-${league.key}`}>
              {league.name}
            </h2>
            {groupByDay(league.matches, (m) => m.kickoff_utc).map((g) => {
              const label = dayHeading(g.day, lang);
              return (
                <div key={g.day}>
                  <h3 class="day-heading">{label}</h3>
                  <ul class="match-list">
                    {g.items.map((m) => (
                      <MatchCard key={m.id} m={m} lang={lang} day={label} league={selected} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        ))}

      {status === 'ok' && selected && visible.length === 0 && (
        <StateBox kind="empty" title={t('home.emptyLeague.title')} body={t('home.emptyLeague.body')}>
          <button type="button" class="btn btn--secondary" onClick={() => choose('')}>
            {t('home.emptyLeague.btn')}
          </button>
        </StateBox>
      )}
    </Page>
  );
}
