import { CONTACT_HREF } from '../components/contact';
import { Page } from '../components/Page';
import { t, useLang } from '../lib/i18n';

const REPO = 'https://github.com/truesaco/WatchParty';

/** Every outside link the project relies on (course guide step 12). Names are proper nouns, so not translated. */
const PROJECT_LINKS: [string, string][] = [
  ['WatchParty source code on GitHub', REPO],
  ['The agent team: .claude/agents', `${REPO}/tree/main/.claude/agents`],
  ['Shared skills: .claude/skills', `${REPO}/tree/main/.claude/skills`],
  ['Knowledge folders', `${REPO}/tree/main/knowledge`],
  ['Expert roster', `${REPO}/blob/main/docs/expert-roster.md`],
  ['Agent brains (models and personalities)', `${REPO}/blob/main/docs/agent-brains.md`],
  ['Research and decision records', `${REPO}/tree/main/docs`],
  ['Course guide: Build Any App With Your Own AI Agent Team', 'https://claude.ai/artifact/LfL5jrYCVci8WDbLwCWhWX'],
  ['Vibe Coding API Directory', 'https://mcp-api.netlify.app/'],
];
const DOC_LINKS: [string, string][] = [
  ['TheSportsDB API', 'https://www.thesportsdb.com/documentation'],
  ['Claude Code subagents', 'https://code.claude.com/docs/en/sub-agents'],
  ['Claude Code skills', 'https://code.claude.com/docs/en/skills'],
  ['Claude API', 'https://docs.claude.com/en/api/overview'],
  ['Supabase Auth', 'https://supabase.com/docs/guides/auth'],
  ['Supabase Google login', 'https://supabase.com/docs/guides/auth/social-login/auth-google'],
  ['Supabase row level security', 'https://supabase.com/docs/guides/database/postgres/row-level-security'],
  ['Netlify docs', 'https://docs.netlify.com/'],
  ['MDN Progressive Web Apps', 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps'],
  ['Apple Human Interface Guidelines', 'https://developer.apple.com/design/human-interface-guidelines'],
  ['GitHub REST API: repository contents', 'https://docs.github.com/en/rest/repos/contents'],
];

function LinkList({ links }: { links: [string, string][] }) {
  return (
    <ul class="link-list">
      {links.map(([label, href]) => (
        <li key={href}>
          <a href={href} target="_blank" rel="noopener noreferrer">
            {label} <span class="sr-only">{t('resources.links.newTab')}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function Resources() {
  useLang();
  return (
    <Page title={t('resources.title')}>
      <section class="stack" aria-labelledby="r-data">
        <h2 class="title" id="r-data">
          {t('resources.data.title')}
        </h2>
        <p>{t('resources.data.body')}</p>
        <p>{t('resources.data.geo')}</p>
        <a href="https://www.thesportsdb.com" target="_blank" rel="noopener noreferrer">
          {t('resources.data.link')}
        </a>
      </section>
      <section class="stack" aria-labelledby="r-install">
        <h2 class="title" id="r-install">
          {t('resources.install.title')}
        </h2>
        <h3 class="headline">{t('resources.install.ios.title')}</h3>
        <ol>
          {[1, 2, 3, 4].map((n) => (
            <li key={n}>{t(`resources.install.ios.${n}`)}</li>
          ))}
        </ol>
        <h3 class="headline">{t('resources.install.android.title')}</h3>
        <ol>
          {[1, 2, 3].map((n) => (
            <li key={n}>{t(`resources.install.android.${n}`)}</li>
          ))}
        </ol>
      </section>
      <section class="stack" aria-labelledby="r-team">
        <h2 class="title" id="r-team">
          {t('resources.team.title')}
        </h2>
        <p>{t('resources.team.body')}</p>
        <p class="footnote">{t('resources.team.note')}</p>
      </section>
      <section class="stack" aria-labelledby="r-links">
        <h2 class="title" id="r-links">
          {t('resources.links.title')}
        </h2>
        <h3 class="headline">{t('resources.links.project')}</h3>
        <LinkList links={PROJECT_LINKS} />
        <h3 class="headline">{t('resources.links.docs')}</h3>
        <LinkList links={DOC_LINKS} />
      </section>
      <section class="stack" aria-labelledby="r-privacy">
        <h2 class="title" id="r-privacy">
          {t('resources.privacy.title')}
        </h2>
        <p>{t('resources.privacy.body')}</p>
      </section>
      <section class="stack" aria-labelledby="r-demo">
        <h2 class="title" id="r-demo">
          {t('resources.demo.title')}
        </h2>
        <p>{t('resources.demo.body')}</p>
      </section>
      <section class="stack" aria-labelledby="r-help">
        <h2 class="title" id="r-help">
          {t('resources.help.title')}
        </h2>
        <p>{t('resources.help.body')}</p>
        {CONTACT_HREF && <a href={CONTACT_HREF}>{t('contact.cta')}</a>}
      </section>
    </Page>
  );
}
