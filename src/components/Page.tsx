// Every route renders inside <Page>: <main id="main">, exactly one <h1>, document title, and on navigation
// focus moves to the <h1> with a polite announcement (docs/09 section 0).
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { t, useLang } from '../lib/i18n';
import { announce } from './announce';

let firstPage = true; // do not steal focus from the skip link on the very first load

export function Page({ title, h1, children }: { title: string; h1?: ComponentChildren; children?: ComponentChildren }) {
  const lang = useLang();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!firstPage) {
      heading.current?.focus();
      announce(t('a11y.page', { title }));
    }
    firstPage = false;
  }, []);

  useEffect(() => {
    document.title = t('a11y.pageTitle', { title });
  }, [title, lang]);

  return (
    <main id="main" class="app-main">
      <h1 class="title-large" tabIndex={-1} ref={heading}>
        {h1 ?? title}
      </h1>
      {children}
    </main>
  );
}
