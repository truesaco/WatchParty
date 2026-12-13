// One upcoming match in the owner's list: switch + inline panel (docs/09 section 5b).
import { useEffect, useRef, useState } from 'preact/hooks';
import { announce } from './announce';
import { isOnline } from './online';
import type { Match } from './matchesData';
import { t } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { formatTime, type Locale } from '../lib/time';

export interface Listing {
  id: string;
  match_id: string;
  sound_on: boolean;
  special: string | null;
}

const MAX_SPECIAL = 280;

function saveErrorKey(e: { message?: string; code?: string; status?: number }): string {
  if (!isOnline()) return 'owner.offline';
  if (e.status === 401 || e.code === 'PGRST301' || /jwt/i.test(e.message ?? '')) return 'err.session';
  return 'err.network';
}

export function OwnerMatchRow({
  match,
  venueId,
  soundDefault,
  listing,
  lang,
  onSaved,
  onRemoved,
}: {
  match: Match;
  venueId: string;
  soundDefault: boolean;
  listing: Listing | undefined;
  lang: Locale;
  onSaved: (l: Listing) => void;
  onRemoved: (matchId: string) => void;
}) {
  const [mode, setMode] = useState<null | 'edit' | 'remove'>(null);
  const [sound, setSound] = useState(listing?.sound_on ?? soundDefault);
  const [special, setSpecial] = useState(listing?.special ?? '');
  const [terms, setTerms] = useState(Boolean(listing)); // already confirmed when it was first listed
  const [termsErr, setTermsErr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstRadio = useRef<HTMLInputElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const prevMode = useRef(mode);
  const listed = Boolean(listing);
  const names = `${match.home_team} vs ${match.away_team}`;
  const panelId = `panel-${match.id}`;
  const tooLong = special.length > MAX_SPECIAL;

  useEffect(() => {
    if (mode === 'edit') firstRadio.current?.focus();
    else if (mode === 'remove') keepRef.current?.focus();
    else if (prevMode.current) toggleRef.current?.focus();
    prevMode.current = mode;
  }, [mode]);

  function onSwitch() {
    setError(null);
    setSaved(false);
    if (listed) setMode(mode === 'remove' ? null : 'remove');
    else setMode(mode === 'edit' ? null : 'edit');
  }

  async function save(e: Event) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setTermsErr(!terms);
    if (tooLong || !terms) return;
    if (!isOnline()) return setError('owner.offline');
    setBusy(true);
    try {
      const values = { sound_on: sound, special: special.trim() || null };
      const res = listing
        ? await supabase.from('venue_matches').update(values).eq('id', listing.id).select('id,match_id,sound_on,special').single()
        : await supabase.from('venue_matches').insert({ venue_id: venueId, match_id: match.id, ...values }).select('id,match_id,sound_on,special').single();
      if (res.error || !res.data) setError(saveErrorKey(res.error ?? {}));
      else {
        onSaved(res.data as Listing);
        setSaved(true);
        announce(t('owner.saved'));
      }
    } catch {
      setError('err.network');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!listing) return;
    setError(null);
    if (!isOnline()) return setError('owner.offline');
    setBusy(true);
    try {
      const { error: e } = await supabase.from('venue_matches').delete().eq('id', listing.id);
      if (e) setError(saveErrorKey(e));
      else {
        announce(t('owner.removed'));
        setMode(null);
        setSaved(false);
        setSpecial('');
        setTerms(false);
        setSound(soundDefault);
        onRemoved(match.id);
      }
    } catch {
      setError('err.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li class="match-row">
      <div class="match-row__head">
        <div class="match-row__info">
          <p class="match-row__teams">{names}</p>
          <p class="match-row__time">
            <time datetime={match.kickoff_utc}>{t('time.et', { time: formatTime(match.kickoff_utc, lang) })}</time>
          </p>
        </div>
        <button
          type="button"
          class="toggle"
          role="switch"
          aria-checked={listed || mode === 'edit'}
          aria-controls={panelId}
          ref={toggleRef}
          onClick={onSwitch}
        >
          <span class="toggle__track" aria-hidden="true" />
          <span>
            {t('owner.showing')}
            <span class="sr-only">: {names}</span>
          </span>
        </button>
        {listed && mode !== 'remove' && (
          <button
            type="button"
            class="btn btn--secondary btn--small"
            aria-expanded={mode === 'edit'}
            aria-controls={panelId}
            aria-label={t('owner.btn.edit.label', { home: match.home_team, away: match.away_team })}
            onClick={() => {
              setSaved(false);
              setMode(mode === 'edit' ? null : 'edit');
            }}
          >
            {t('owner.btn.edit')}
          </button>
        )}
      </div>

      <div class="match-row__panel" id={panelId} hidden={mode === null}>
        {mode === 'remove' && (
          <>
            <p class="headline">{t('owner.remove.title')}</p>
            <p>{t('owner.remove.body')}</p>
            <div class="row">
              <button type="button" class="btn btn--danger" disabled={busy} onClick={remove}>
                {t('common.remove')}
              </button>
              <button type="button" class="btn btn--secondary" ref={keepRef} onClick={() => setMode(null)}>
                {t('common.keep')}
              </button>
            </div>
          </>
        )}
        {mode === 'edit' && (
          <form class="stack" onSubmit={save} noValidate>
            <fieldset class="field">
              <legend class="field__label">{t('owner.sound.label')}</legend>
              <label class="choice">
                <input type="radio" name={`sound-${match.id}`} checked={sound} ref={firstRadio} onChange={() => setSound(true)} />
                {t('venue.sound.on')}
              </label>
              <label class="choice">
                <input type="radio" name={`sound-${match.id}`} checked={!sound} onChange={() => setSound(false)} />
                {t('venue.sound.off')}
              </label>
            </fieldset>
            <div class={`field${tooLong ? ' field--invalid' : ''}`}>
              <label class="field__label" for={`special-${match.id}`}>
                {t('owner.special.label')}
              </label>
              <textarea
                class="input"
                id={`special-${match.id}`}
                value={special}
                aria-describedby={`count-${match.id}`}
                aria-invalid={tooLong ? 'true' : undefined}
                onInput={(e) => setSpecial((e.currentTarget as HTMLTextAreaElement).value)}
              />
              <p class="field__count" id={`count-${match.id}`}>
                {t('owner.special.count', { count: special.length })}
              </p>
              {tooLong && (
                <p class="field__error" role="alert">
                  {t('owner.err.special.long')}
                </p>
              )}
            </div>
            <div class={`field${termsErr ? ' field--invalid' : ''}`}>
              <label class="choice">
                <input
                  type="checkbox"
                  checked={terms}
                  aria-invalid={termsErr ? 'true' : undefined}
                  aria-describedby={termsErr ? `terms-err-${match.id}` : undefined}
                  onChange={(e) => {
                    setTerms((e.currentTarget as HTMLInputElement).checked);
                    setTermsErr(false);
                  }}
                />
                {t('owner.terms')}
              </label>
              {termsErr && (
                <p class="field__error" id={`terms-err-${match.id}`}>
                  {t('owner.err.terms')}
                </p>
              )}
            </div>
            {error && (
              <p class="form-error" role="alert">
                {t(error)}
              </p>
            )}
            <button type="submit" class="btn btn--primary btn--block" aria-busy={busy} disabled={busy}>
              {busy ? t('status.saving') : t('owner.btn.save')}
            </button>
            <p class="footnote" role="status">
              {saved ? t('owner.saved') : ''}
            </p>
          </form>
        )}
        {mode === 'remove' && error && (
          <p class="form-error" role="alert">
            {t(error)}
          </p>
        )}
      </div>
    </li>
  );
}
