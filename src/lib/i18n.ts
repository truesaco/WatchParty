// t('flat.dotted.key') with English fallback. Messages: src/i18n/en.json and es-US.json (owned by Wren).
// Language: saved choice in localStorage, else navigator.language (es* → es-US), else English.
import { useEffect, useState } from 'preact/hooks';
import en from '../i18n/en.json';
import esUS from '../i18n/es-US.json';
import type { Locale } from './time';

export type Lang = Locale;
type Messages = Record<string, string>;

const MESSAGES: Record<Lang, Messages> = { en: en as Messages, 'es-US': esUS as Messages };
const STORAGE_KEY = 'wp.lang';

function storedLang(): Lang | null {
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    return v === 'en' || v === 'es-US' ? v : null;
  } catch {
    return null; // storage blocked (private mode)
  }
}

export function detectLang(): Lang {
  const saved = storedLang();
  if (saved) return saved;
  const nav = globalThis.navigator?.language ?? 'en';
  return nav.toLowerCase().startsWith('es') ? 'es-US' : 'en';
}

let current: Lang = detectLang();
const listeners = new Set<(l: Lang) => void>();

function applyDocumentLang(l: Lang) {
  if (globalThis.document) document.documentElement.lang = l;
}
applyDocumentLang(current);

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang): void {
  current = l;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, l);
  } catch {
    /* ignore */
  }
  applyDocumentLang(l);
  listeners.forEach((fn) => fn(l));
}

export function toggleLang(): Lang {
  setLang(current === 'en' ? 'es-US' : 'en');
  return current;
}

/** Translate a key. `{name}` placeholders are replaced from `vars`. Missing key → English → the key itself. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const msg = MESSAGES[current][key] ?? MESSAGES.en[key] ?? key;
  return vars ? msg.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : msg;
}

/** Re-renders the calling component when the language changes. */
export function useLang(): Lang {
  const [lang, set] = useState<Lang>(current);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return lang;
}
