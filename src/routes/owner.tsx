// "/owner" My venue (docs/09 section 5): create the venue, then pick the matches shown. RLS enforces ownership; the
// DB forces status 'pending' and promotes the profile to owner on insert (migration 20261212000000).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { announce } from '../components/announce';
import { TextField } from '../components/Fields';
import { DemoBadge } from '../components/Badges';
import { SOUTH_FLORIDA_CITIES, isHttpUrl } from '../components/format';
import { dayHeading, groupByLeague } from '../components/matchGroups';
import { useMatches } from '../components/matchesData';
import { isOnline, useOnline } from '../components/online';
import { OwnerMatchRow, type Listing } from '../components/OwnerMatchRow';
import { Page } from '../components/Page';
import { SignedInGate } from '../components/Guards';
import { RetryButton, SkeletonList, StateBox } from '../components/States';
import { refreshProfile, useSession } from '../lib/auth';
import { geocodeAddress, parseCoordinate } from '../lib/geocode';
import { t, useLang } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { groupByDay } from '../lib/time';

interface Venue {
  id: string;
  name: string;
  status: 'pending' | 'approved' | 'hidden';
  sound_default: boolean;
  is_demo: boolean;
}
const VENUE_COLUMNS = 'id,name,status,sound_default,is_demo';

function networkKey(e: { message?: string }): string {
  if (!isOnline()) return 'owner.offline';
  return /fetch|network/i.test(e.message ?? '') ? 'err.network' : 'err.generic';
}

// ---------------------------------------------------------------- 5a Create venue
function CreateVenue({ userId, onCreated }: { userId: string; onCreated: (v: Venue) => void }) {
  useLang();
  const [f, setF] = useState({ name: '', address: '', city: '', phone: '', website: '', lat: '', lng: '' });
  const [manual, setManual] = useState(false); // geocoding failed: show the latitude/longitude fallback (D25)
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [sound, setSound] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'address' | 'city' | 'website' | 'lat' | 'lng', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const firstManual = useRef(true);
  useEffect(() => {
    if (manual && firstManual.current) refs.lat.current?.focus(); // lead the owner to the fallback fields
    firstManual.current = !manual;
  }, [manual]);
  const refs = { name: useRef<HTMLInputElement>(null), address: useRef<HTMLInputElement>(null), city: useRef<HTMLInputElement>(null), website: useRef<HTMLInputElement>(null), lat: useRef<HTMLInputElement>(null), lng: useRef<HTMLInputElement>(null) };
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  // Changing the address or city starts over: look it up again on the next save.
  const setAddr = (k: 'address' | 'city') => (v: string) => {
    setManual(false);
    set(k)(v);
  };

  async function submit(e: Event) {
    e.preventDefault();
    setFormError(null);
    const next: typeof errors = {};
    if (f.name.trim().length < 2 || f.name.trim().length > 80) next.name = t('owner.err.name');
    if (!f.address.trim()) next.address = t('owner.err.address');
    if (f.city.trim().length < 2) next.city = t('owner.err.city');
    if (f.website.trim() && !isHttpUrl(f.website.trim())) next.website = t('owner.err.website');
    const latTxt = f.lat.trim();
    const lngTxt = f.lng.trim();
    let coords: { lat: number; lng: number } | null = null;
    if (manual && (latTxt || lngTxt)) {
      const lat = parseCoordinate(latTxt, 24, 31);
      const lng = parseCoordinate(lngTxt, -88, -79.5);
      if (lat == null) next.lat = t(latTxt ? 'owner.geo.err.lat' : 'owner.geo.err.both');
      if (lng == null) next.lng = t(lngTxt ? 'owner.geo.err.lng' : 'owner.geo.err.both');
      if (lat != null && lng != null) coords = { lat, lng };
    }
    setErrors(next);
    const first = (['name', 'address', 'city', 'website', 'lat', 'lng'] as const).find((k) => next[k]);
    if (first) return refs[first].current?.focus();
    if (!isOnline()) return setFormError('owner.offline');
    setBusy(true);
    try {
      // One lookup per save, only when we have no coordinates yet. A manual entry (or an empty retry) skips it.
      if (!coords && !manual) {
        setGeoNote(t('owner.geo.finding'));
        const g = await geocodeAddress(f.address.trim(), f.city.trim());
        setGeoNote(null);
        if (g) coords = g;
        else {
          setManual(true);
          setBusy(false);
          return;
        }
      }
      const { data, error } = await supabase
        .from('venues')
        .insert({
          owner_id: userId, // RLS requires it to be the caller; the DB forces status 'pending'
          name: f.name.trim(),
          address: f.address.trim(),
          city: f.city.trim(),
          phone: f.phone.trim() || null,
          website: f.website.trim() || null,
          sound_default: sound,
          latitude: coords?.lat ?? null,
          longitude: coords?.lng ?? null,
        })
        .select(VENUE_COLUMNS)
        .single();
      if (error || !data) setFormError(networkKey(error ?? {}));
      else {
        refreshProfile(); // the insert promoted this profile to owner
        announce(t('owner.created'));
        onCreated(data as Venue);
      }
    } catch {
      setFormError('err.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title={t('owner.create.title')}>
      <a href="/account">{t('account.title')}</a>
      <p class="muted">{t('owner.create.intro')}</p>
      {!online && (
        <p class="banner banner--warn" role="status">
          {t('owner.offline')}
        </p>
      )}
      <form class="stack" onSubmit={submit} noValidate>
        {formError && (
          <div class="form-error" role="alert">
            <p>{t(formError)}</p>
          </div>
        )}
        <TextField id="v-name" label={t('owner.field.name')} autoComplete="organization" value={f.name} onInput={set('name')} error={errors.name} inputRef={refs.name} />
        <TextField id="v-address" label={t('owner.field.address')} autoComplete="street-address" value={f.address} onInput={setAddr('address')} error={errors.address} inputRef={refs.address} />
        <TextField id="v-city" label={t('owner.field.city')} autoComplete="address-level2" list="v-cities" value={f.city} onInput={setAddr('city')} error={errors.city} inputRef={refs.city} />
        <datalist id="v-cities">
          {SOUTH_FLORIDA_CITIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {manual && (
          <div class="stack">
            <p class="banner banner--warn" role="status">
              {t('owner.geo.manual')}
            </p>
            <TextField id="v-lat" label={t('owner.field.lat')} inputMode="text" hint={t('owner.geo.hint')} value={f.lat} onInput={set('lat')} error={errors.lat} inputRef={refs.lat} />
            <TextField id="v-lng" label={t('owner.field.lng')} inputMode="text" value={f.lng} onInput={set('lng')} error={errors.lng} inputRef={refs.lng} />
          </div>
        )}
        <TextField id="v-phone" label={t('owner.field.phone')} type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onInput={set('phone')} />
        <TextField id="v-website" label={t('owner.field.website')} type="url" inputMode="url" autoComplete="url" mailish value={f.website} onInput={set('website')} error={errors.website} inputRef={refs.website} />
        <div class="field">
          <label class="choice">
            <input type="checkbox" checked={sound} aria-describedby="v-sound-hint" onChange={(e) => setSound((e.currentTarget as HTMLInputElement).checked)} />
            {t('owner.field.sound')}
          </label>
          <p class="field__help" id="v-sound-hint">
            {t('owner.field.sound.hint')}
          </p>
        </div>
        <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
          {busy ? t('status.saving') : t('owner.btn.create')}
        </button>
        <p class="footnote" role="status" aria-live="polite">
          {geoNote}
        </p>
      </form>
    </Page>
  );
}

// ---------------------------------------------------------------- 5b Venue exists
function StatusCard({ venue, focus }: { venue: Venue; focus: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, []);
  const key = venue.status === 'approved' ? 'live' : venue.status;
  return (
    <section class={`status-card status-card--${key}`} aria-labelledby="status-title">
      <h2 class="status-card__label" id="status-title" tabIndex={-1} ref={ref}>
        {t(`owner.status.${key}.title`)}
      </h2>
      <p class="status-card__body">{t(`owner.status.${key}.body`)}</p>
      {venue.is_demo && (
        <p>
          <DemoBadge />
        </p>
      )}
    </section>
  );
}

function VenueDashboard({ venue, justCreated }: { venue: Venue; justCreated: boolean }) {
  const lang = useLang();
  const online = useOnline();
  const { status, matches, reload } = useMatches();
  const [league, setLeague] = useState('');
  const [listings, setListings] = useState<Map<string, Listing> | null>(null);
  const [listError, setListError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    setListError(false);
    supabase
      .from('venue_matches')
      .select('id,match_id,sound_on,special')
      .eq('venue_id', venue.id)
      .then(
        ({ data, error }) => {
          if (!live) return;
          if (error) setListError(true);
          else setListings(new Map(((data ?? []) as Listing[]).map((l) => [l.match_id, l])));
        },
        () => live && setListError(true),
      );
    return () => {
      live = false;
    };
  }, [venue.id, nonce]);

  const leagues = useMemo(() => groupByLeague(matches), [matches]);
  const shown = league ? leagues.filter((l) => l.key === league) : leagues;
  const all = shown.flatMap((l) => l.matches);
  const loading = status === 'loading' || (listings === null && !listError);

  return (
    <Page title={venue.name}>
      <StatusCard venue={venue} focus={justCreated} />
      {!online && (
        <p class="banner banner--warn" role="status">
          {t('owner.offline')}
        </p>
      )}
      <h2 class="title">{t('owner.matches.title')}</h2>
      <p class="muted">{t('owner.matches.intro')}</p>
      <div class="field">
        <label class="field__label" for="owner-league">
          {t('home.league.label')}
        </label>
        <select class="select" id="owner-league" value={league} onChange={(e) => setLeague((e.currentTarget as HTMLSelectElement).value)}>
          <option value="">{t('home.league.all')}</option>
          {leagues.map((l) => (
            <option key={l.key} value={l.key}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      {(status === 'error' || listError) && (
        <StateBox kind="error" title={t('common.error')}>
          <RetryButton
            onClick={() => {
              reload();
              setNonce(nonce + 1);
            }}
          />
        </StateBox>
      )}
      {loading && status !== 'error' && !listError && <SkeletonList count={5} />}
      {!loading && status === 'ok' && !listError && all.length === 0 && <StateBox kind="empty" title={t('owner.matches.empty')} />}
      {!loading && status === 'ok' && listings &&
        groupByDay(all, (m) => m.kickoff_utc).map((g) => (
          <div key={g.day}>
            <h3 class="day-heading">{dayHeading(g.day, lang)}</h3>
            <ul class="match-list">
              {g.items.map((m) => (
                <OwnerMatchRow
                  key={m.id}
                  match={m}
                  venueId={venue.id}
                  soundDefault={venue.sound_default}
                  listing={listings.get(m.id)}
                  lang={lang}
                  onSaved={(l) => setListings((prev) => new Map(prev ?? []).set(l.match_id, l))}
                  onRemoved={(id) =>
                    setListings((prev) => {
                      const next = new Map(prev ?? []);
                      next.delete(id);
                      return next;
                    })
                  }
                />
              ))}
            </ul>
          </div>
        ))}

      {listings && listings.size > 0 && (
        <section class="banner banner--info">
          <p>{t('owner.featured.card')}</p>
          <a href="/for-bars">{t('owner.featured.link')}</a>
        </section>
      )}
    </Page>
  );
}

function OwnerDashboard() {
  useLang();
  const { session } = useSession();
  const userId = session!.user.id;
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'ok'; venue: Venue | null }>({ status: 'loading' });
  const [created, setCreated] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    supabase
      .from('venues')
      .select(VENUE_COLUMNS)
      .eq('owner_id', userId)
      .order('created_at')
      .limit(1)
      .then(
        ({ data, error }) => {
          if (!live) return;
          setState(error ? { status: 'error' } : { status: 'ok', venue: ((data ?? [])[0] as Venue | undefined) ?? null });
        },
        () => live && setState({ status: 'error' }),
      );
    return () => {
      live = false;
    };
  }, [userId, nonce]);

  if (state.status === 'loading') {
    return (
      <Page title={t('owner.title')}>
        <SkeletonList count={4} />
      </Page>
    );
  }
  if (state.status === 'error') {
    return (
      <Page title={t('owner.title')}>
        <StateBox kind="error" title={t('common.error')}>
          <RetryButton onClick={() => setNonce(nonce + 1)} />
        </StateBox>
      </Page>
    );
  }
  if (!state.venue) {
    return (
      <CreateVenue
        userId={userId}
        onCreated={(v) => {
          setCreated(true);
          setState({ status: 'ok', venue: v });
        }}
      />
    );
  }
  return <VenueDashboard venue={state.venue} justCreated={created} />;
}

export default function Owner() {
  useLang();
  return (
    <SignedInGate title={t('owner.title')} intro={t('auth.guard.owner')}>
      <OwnerDashboard />
    </SignedInGate>
  );
}
