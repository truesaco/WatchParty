// axe (WCAG 2.2 AA tags) in light mode on the main screens. Zero serious or critical violations.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_GOOGLE, gotoReady, mockNetwork, OWNER, signInAs, type Persona } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250); // let skeletons and focus settle
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] }).withTags(TAGS).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map((v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

const pages: Array<{ path: string; label: string; persona?: Persona; venueRows?: unknown[] }> = [
  { path: '/', label: 'home' },
  { path: '/match/m-epl-1', label: 'match' },
  { path: '/auth/login', label: 'login' },
  { path: '/owner', label: 'owner', persona: OWNER, venueRows: [{ id: 'v9', name: 'Mi Bar (Demo)', status: 'approved', sound_default: true, is_demo: true }] },
  {
    path: '/admin',
    label: 'admin',
    persona: ADMIN_GOOGLE,
    venueRows: [
      { id: 'a1', name: 'Pending Pub (Demo)', address: '1 Main St', city: 'Miami', phone: null, website: null, is_demo: true, status: 'pending', is_featured: false, featured_until: null, owner: { display_name: 'Owner One' } },
      { id: 'a2', name: 'Live Lounge (Demo)', address: '2 Main St', city: 'Hialeah', phone: null, website: null, is_demo: true, status: 'approved', is_featured: true, featured_until: null, owner: { display_name: 'Owner Two' } },
    ],
  },
  { path: '/admin/agents', label: 'agent console', persona: ADMIN_GOOGLE },
];

test.describe('axe, light mode', () => {
  for (const p of pages) {
    test(`${p.label} has no serious or critical violations`, async ({ page, context }) => {
      await mockNetwork(context, { persona: p.persona, venueRows: p.venueRows });
      if (p.persona) await signInAs(context, p.persona);
      await gotoReady(page, p.path);
      if (p.label === 'match') await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();
      if (p.label === 'agent console') await expect(page.locator('article.agent-card')).toHaveCount(14);
      if (p.label === 'home') await expect(page.locator('.match-card').first()).toBeVisible();
      await scan(page, p.label);
    });
  }
});
