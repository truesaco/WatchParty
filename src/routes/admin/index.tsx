// "/admin" Venues and Matches tabs (docs/09 section 6). Guard order and D23 live in <AdminGuard>; the database enforces
// the same rules (is_admin() needs a Google session), so a failed call here just shows the error.
import { useLocation } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import { announce } from '../../components/announce';
import { DemoBadge } from '../../components/Badges';
import { easternToUtc } from '../../components/easternInput';
import { TextField } from '../../components/Fields';
import { isHttpUrl } from '../../components/format';
import { AdminGuard } from '../../components/Guards';
import { invalidateMatches } from '../../components/matchesData';
import { isOnline } from '../../components/online';
import { Page } from '../../components/Page';
import { RetryButton, SkeletonList, StateBox } from '../../components/States';
import { t, useLang } from '../../lib/i18n';
import { LEAGUES } from '../../lib/leagues';
import { supabase } from '../../lib/supabase';
import { formatKickoff } from '../../lib/time';

interface AdminVenue {
  id: string;
  name: string;
  address: string;
  city: string;
  phone: string | null;
  website: string | null;
  is_demo: boolean;
  status: 'pending' | 'approved' | 'hidden';
  is_featured: boolean;
  featured_until: string | null;
  owner: { display_name: string | null } | null;
}

const STATUS_LABEL = { pending: 'admin.status.pending', approved: 'admin.status.live', hidden: 'admin.status.hidden' } as const;

function errKey(e: { message?: string }): string {
  if (!isOnline()) return 'err.offline';
  return /fetch|network/i.test(e.message ?? '') ? 'err.network' : 'err.generic';
}

function etDateOf(iso: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso));
}

function VenueDetails({ v }: { v: AdminVenue }) {
  return (
    <>
      <p>
        {v.address}, {v.city}
      </p>
      {v.phone && <p>{v.phone}</p>}
      {isHttpUrl(v.website) && (
        <p>
          <a href={v.website} target="_blank" rel="noopener noreferrer">
            {v.website}
          </a>
        </p>
      )}
      {v.owner?.display_name && <p class="footnote">{t('admin.owner.name', { name: v.owner.display_name })}</p>}
    </>
  );
}

function VenueRow({ v, onChanged, setStatusMsg }: { v: AdminVenue; onChanged: () => void; setStatusMsg: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [featured, setFeatured] = useState(v.is_featured);
  const [until, setUntil] = useState(etDateOf(v.featured_until));
  const [confirmHide, setConfirmHide] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function setVenueStatus(status: 'approved' | 'hidden') {
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase.from('venues').update({ status }).eq('id', v.id);
      if (e) setError(errKey(e));
      else {
        const msg = t(status === 'approved' ? 'admin.approved' : 'admin.hidden', { name: v.name });
        setStatusMsg(msg);
        announce(msg);
        setConfirmHide(false);
        onChanged();
      }
    } catch {
      setError('err.network');
    } finally {
      setBusy(false);
    }
  }

  async function saveFeatured() {
    setBusy(true);
    setError(null);
    try {
      const endIso = featured && until ? easternToUtc(until, '23:59') : null;
      const { error: e } = await supabase.rpc('admin_set_featured', { p_venue: v.id, p_featured: featured, p_until: endIso });
      if (e) setError(errKey(e));
      else {
        announce(t('owner.saved'));
        onChanged();
      }
    } catch {
      setError('err.network');
    } finally {
      setBusy(false);
    }
  }

  const manageId = `manage-${v.id}`;
  return (
    <li class="venue-card">
      <div class="venue-card__head">
        <h3 class="venue-card__name">{v.name}</h3>
        {v.is_demo && <DemoBadge />}
      </div>
      <p>
        {t(STATUS_LABEL[v.status])} · {v.is_featured ? t('admin.featured.on') : t('admin.featured.off')}
      </p>
      <VenueDetails v={v} />
      <div class="venue-card__actions">
        {v.status === 'pending' && (
          <button type="button" class="btn btn--primary" disabled={busy} aria-label={t('admin.btn.approve.label', { name: v.name })} onClick={() => setVenueStatus('approved')}>
            {t('admin.btn.approve')}
          </button>
        )}
        {v.status !== 'hidden' && !confirmHide && (
          <button type="button" class="btn btn--secondary" aria-label={t('admin.btn.hide.label', { name: v.name })} onClick={() => setConfirmHide(true)}>
            {t('admin.btn.hide')}
          </button>
        )}
        {v.status === 'hidden' && (
          <button type="button" class="btn btn--secondary" disabled={busy} onClick={() => setVenueStatus('approved')}>
            {t('admin.btn.show')}
          </button>
        )}
        <button type="button" class="btn btn--secondary" aria-expanded={open} aria-controls={manageId} onClick={() => setOpen(!open)}>
          {t('admin.btn.manage')}
        </button>
      </div>
      {confirmHide && (
        <div class="stack" role="group" aria-label={t('admin.btn.hide.label', { name: v.name })}>
          <p>{t('admin.hide.confirm', { name: v.name })}</p>
          <div class="row">
            <button type="button" class="btn btn--danger" disabled={busy} onClick={() => setVenueStatus('hidden')}>
              {t('admin.btn.hide')}
            </button>
            <button type="button" class="btn btn--secondary" onClick={() => setConfirmHide(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
      <div id={manageId} class="stack" hidden={!open}>
        <button type="button" class="toggle" role="switch" aria-checked={featured} aria-label={t('admin.featured.label', { name: v.name })} onClick={() => setFeatured(!featured)}>
          <span class="toggle__track" aria-hidden="true" />
          <span>{featured ? t('admin.featured.on') : t('admin.featured.off')}</span>
        </button>
        <div class="field">
          <label class="field__label" for={`until-${v.id}`}>
            {t('admin.featured.until')}
          </label>
          <input class="input" id={`until-${v.id}`} type="date" value={until} disabled={!featured} aria-describedby={`until-hint-${v.id}`} onInput={(e) => setUntil((e.currentTarget as HTMLInputElement).value)} />
          <p class="field__help" id={`until-hint-${v.id}`}>
            {t('admin.featured.hint')}
          </p>
        </div>
        <button type="button" class="btn btn--primary" aria-busy={busy} disabled={busy} onClick={saveFeatured}>
          {t('common.save')}
        </button>
      </div>
      {error && (
        <p class="form-error" role="alert">
          {t(error)}
        </p>
      )}
    </li>
  );
}

function VenuesTab() {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'ok'; venues: AdminVenue[] }>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let live = true;
    supabase
      .from('venues')
      .select('id,name,address,city,phone,website,is_demo,status,is_featured,featured_until,owner:profiles!owner_id(display_name)')
      .order('name')
      .then(
        ({ data, error }) => live && setState(error ? { status: 'error' } : { status: 'ok', venues: (data ?? []) as unknown as AdminVenue[] }),
        () => live && setState({ status: 'error' }),
      );
    return () => {
      live = false;
    };
  }, [nonce]);

  if (state.status === 'loading') return <SkeletonList count={3} />;
  if (state.status === 'error') {
    return (
      <StateBox kind={isOnline() ? 'error' : 'offline'} title={isOnline() ? t('common.error') : t('err.offline')}>
        <RetryButton onClick={() => { setState({ status: 'loading' }); setNonce(nonce + 1); }} />
      </StateBox>
    );
  }
  const pending = state.venues.filter((v) => v.status === 'pending');
  const refresh = () => setNonce(nonce + 1);
  return (
    <>
      <p role="status" class="footnote">
        {msg}
      </p>
      <section class="stack" aria-labelledby="pending-title">
        <h2 class="title" id="pending-title">
          {t('admin.pending.title')} ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p>{t('admin.pending.empty')}</p>
        ) : (
          <ul class="venue-list">
            {pending.map((v) => (
              <VenueRow key={v.id} v={v} onChanged={refresh} setStatusMsg={setMsg} />
            ))}
          </ul>
        )}
      </section>
      <section class="stack" aria-labelledby="all-title">
        <h2 class="title" id="all-title">
          {t('admin.all.title')}
        </h2>
        <ul class="venue-list">
          {state.venues.filter((v) => v.status !== 'pending').map((v) => (
            <VenueRow key={v.id} v={v} onChanged={refresh} setStatusMsg={setMsg} />
          ))}
        </ul>
      </section>
    </>
  );
}

interface ManualMatch {
  id: string;
  league_name: string;
  home_team: string;
  away_team: string;
  kickoff_utc: string;
}

function MatchesTab() {
  const lang = useLang();
  const [league, setLeague] = useState(LEAGUES[0]!.id);
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [errors, setErrors] = useState<{ teams?: string; kickoff?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<ManualMatch[]>([]);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    supabase
      .from('matches')
      .select('id,league_name,home_team,away_team,kickoff_utc')
      .eq('source', 'manual')
      .gte('kickoff_utc', new Date().toISOString())
      .order('kickoff_utc')
      .limit(10)
      .then(({ data }) => live && setRecent((data ?? []) as ManualMatch[]), () => undefined);
    return () => {
      live = false;
    };
  }, [nonce]);

  async function submit(e: Event) {
    e.preventDefault();
    setDone(false);
    setFormError(null);
    const kickoff = easternToUtc(date, time);
    const next: typeof errors = {};
    if (!home.trim() || !away.trim()) next.teams = t('admin.err.teams');
    if (!kickoff) next.kickoff = t('admin.err.kickoff');
    setErrors(next);
    if (next.teams || next.kickoff || !kickoff) return;
    if (!isOnline()) return setFormError('err.offline');
    setBusy(true);
    try {
      const lg = LEAGUES.find((l) => l.id === league)!;
      const { error } = await supabase.rpc('admin_add_match', {
        p_league_name: lg.name,
        p_home_team: home.trim(),
        p_away_team: away.trim(),
        p_kickoff_utc: kickoff,
        p_league_id: lg.id,
        p_stadium: null,
      });
      if (error) setFormError(errKey(error));
      else {
        setDone(true);
        announce(t('admin.match.added'));
        setHome('');
        setAway('');
        setDate('');
        setTime('');
        invalidateMatches();
        setNonce(nonce + 1);
      }
    } catch {
      setFormError('err.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2 class="title">{t('admin.match.title')}</h2>
      <form class="stack" onSubmit={submit} noValidate>
        {formError && (
          <p class="form-error" role="alert">
            {t(formError)}
          </p>
        )}
        <div class="field">
          <label class="field__label" for="m-league">
            {t('admin.match.league')}
          </label>
          <select class="select" id="m-league" value={league} onChange={(e) => setLeague((e.currentTarget as HTMLSelectElement).value)}>
            {LEAGUES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <TextField id="m-home" label={t('admin.match.home')} value={home} onInput={setHome} error={errors.teams} />
        <TextField id="m-away" label={t('admin.match.away')} value={away} onInput={setAway} />
        <TextField id="m-date" label={t('admin.match.date')} type="date" value={date} onInput={setDate} error={errors.kickoff} />
        <TextField id="m-time" label={t('admin.match.time')} type="time" value={time} onInput={setTime} hint={t('admin.match.hint')} />
        <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
          {busy ? t('status.saving') : t('admin.btn.addMatch')}
        </button>
        <p role="status" tabIndex={-1}>
          {done ? t('admin.match.added') : ''}
        </p>
      </form>
      <h2 class="title">{t('admin.match.recent')}</h2>
      {recent.length === 0 ? (
        <p class="muted">{t('admin.matches.empty')}</p>
      ) : (
        <ul class="match-list">
          {recent.map((m) => (
            <li class="match-row" key={m.id}>
              <div class="match-row__head">
                <div class="match-row__info">
                  <p class="match-row__teams">
                    {m.home_team} {t('home.vs')} {m.away_team}
                  </p>
                  <p class="match-row__time">
                    {m.league_name} ·{' '}
                    <time datetime={m.kickoff_utc}>{t('time.et', { time: formatKickoff(m.kickoff_utc, lang) })}</time>
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Admin() {
  useLang();
  const { query, route } = useLocation();
  const tab = query.tab === 'matches' ? 'matches' : 'venues';
  return (
    <AdminGuard>
      <Page title={t('admin.title')}>
        <a href="/admin/agents">{t('admin.agentsLink')}</a>
        <div class="segmented" role="group" aria-label={t('admin.tabs.label')}>
          <button type="button" class="segmented__item" aria-pressed={tab === 'venues'} onClick={() => route('/admin', true)}>
            {t('admin.tab.venues')}
          </button>
          <button type="button" class="segmented__item" aria-pressed={tab === 'matches'} onClick={() => route('/admin?tab=matches', true)}>
            {t('admin.tab.matches')}
          </button>
        </div>
        {tab === 'venues' ? <VenuesTab /> : <MatchesTab />}
      </Page>
    </AdminGuard>
  );
}
