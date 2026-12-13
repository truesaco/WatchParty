import { leagueById } from '../lib/leagues';
import { t } from '../lib/i18n';
import type { Locale } from '../lib/time';
import { addDays, shortDayLabel, todayKeyET } from './format';
import type { Match } from './matchesData';

export interface LeagueGroup {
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

