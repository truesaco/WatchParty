// Fan journey on phone layouts (docs/09 sections 0-2). All data is mocked (helpers.ts).
import { expect, test } from '@playwright/test';
import { FAN, gotoReady, mockNetwork, signInAs } from './helpers';

test.describe('fan', () => {
  test('home shows leagues, days and Eastern times, with no location prompt', async ({ page, context }) => {
    const c = await mockNetwork(context);
    const geo = false;
    await page.addInitScript(() => {
      const g = navigator.geolocation;
      if (g) {
        const flag = () => ((window as unknown as { __geo: boolean }).__geo = true);
        g.getCurrentPosition = flag;
        g.watchPosition = () => (flag(), 0);
      }
    });
    await gotoReady(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeVisible();
    for (const name of ['English Premier League', 'UEFA Champions League', 'Peruvian Primera Division']) {
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    }
    // 14:00Z -> 9:00 AM ET, 20:00Z -> 3:00 PM ET, 00:30Z (next UTC day) -> 7:30 PM ET: always the ET wall clock
    await expect(page.getByText('9:00 AM ET')).toBeVisible();
    await expect(page.getByText('3:00 PM ET')).toBeVisible();
    await expect(page.getByText('7:30 PM ET')).toBeVisible();
    await expect(page.locator('time[datetime="2026-12-13T14:00:00.000Z"]')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText(/Today|Tomorrow|^\w{3}, \w{3} \d+$/);
    await expect(page.getByText(/Updated 8:12 AM ET/)).toBeVisible();
    // league chip filters
    await page.getByRole('button', { name: 'UEFA Champions League' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'English Premier League' })).toHaveCount(0);
    expect(geo || (await page.evaluate(() => (window as unknown as { __geo?: boolean }).__geo))).toBeFalsy();
    expect(c.unexpected).toEqual([]);
  });

  test('match page lists Featured first with Demo badge, sound, special and a Maps link', async ({ page, context }) => {
    const c = await mockNetwork(context);
    await gotoReady(page, '/match/m-epl-1');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Arsenal');
    await expect(page.getByText('Sun, Dec 13, 9:00 AM ET')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText('La Cancha Social (Demo)');
    const names = await page.getByRole('heading', { level: 3 }).allTextContents();
    expect(names).toEqual(['La Cancha Social (Demo)', 'Calle Ocho Pub (Demo)', 'Las Olas Taproom (Demo)']); // server order kept
    const first = page.locator('article', { hasText: 'La Cancha Social (Demo)' });
    await expect(first.getByText('Featured', { exact: true })).toBeVisible();
    await expect(first.getByText('Demo', { exact: true })).toBeVisible();
    await expect(first.getByText('Sound on')).toBeVisible();
    await expect(first.getByText('2x1 pitchers during the match')).toBeVisible();
    await expect(page.locator('article', { hasText: 'Calle Ocho Pub' }).getByText('Sound off')).toBeVisible();
    const dir = first.getByRole('link', { name: 'Directions to La Cancha Social (Demo), opens Maps' });
    const href = (await dir.getAttribute('href')) ?? '';
    expect(href.startsWith('https://www.google.com/maps/dir/?api=1&destination=')).toBe(true);
    expect(href).toContain(encodeURIComponent('123 Brickell Ave, Miami'));
    await expect(dir).toHaveAttribute('target', '_blank');
    await expect(dir).toHaveAttribute('rel', /noopener/);
    await expect(page.getByText('Venues marked Demo are made-up examples.')).toBeVisible();
    await expect(page.getByText(/\d mi$/)).toHaveCount(0); // no distances until Near me is tapped (D25)
    expect(c.unexpected).toEqual([]);
  });

  test('match page does not touch geolocation on load', async ({ page, context }) => {
    await mockNetwork(context);
    await page.addInitScript(() => {
      const g = navigator.geolocation;
      const flag = () => ((window as unknown as { __geo: boolean }).__geo = true);
      g.getCurrentPosition = flag;
      g.watchPosition = () => (flag(), 0);
    });
    await gotoReady(page, '/match/m-epl-1');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Near me' })).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => (window as unknown as { __geo?: boolean }).__geo)).toBeFalsy();
  });

  test('city filter narrows the list and keeps the choice in the URL', async ({ page, context }) => {
    await mockNetwork(context);
    await gotoReady(page, '/match/m-epl-1');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);
    await page.getByLabel('City').selectOption('Fort Lauderdale');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 3 })).toHaveText('Las Olas Taproom (Demo)');
    await expect(page).toHaveURL(/city=Fort(\+|%20)Lauderdale/);
    await expect(page.getByText('1 bar', { exact: true })).toBeVisible();
    await page.getByLabel('City').selectOption('');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);
  });

  test('no horizontal overflow at 320 px', async ({ page, context }) => {
    await mockNetwork(context);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of ['/', '/match/m-epl-1', '/auth/login', '/auth/signup', '/for-bars']) {
      await gotoReady(page, path);
      await page.waitForLoadState('networkidle');
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
      expect(m.sw, `${path} scrollWidth`).toBeLessThanOrEqual(m.cw);
      expect(m.bw, `${path} body scrollWidth`).toBeLessThanOrEqual(m.cw);
    }
  });

  test('nav links and primary buttons are at least 44 px tall', async ({ page, context }) => {
    await mockNetwork(context);
    await gotoReady(page, '/match/m-epl-1');
    await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();
    const small: string[] = [];
    const check = async (loc: ReturnType<typeof page.locator>, label: string) => {
      for (const el of await loc.all()) {
        const b = await el.boundingBox();
        if (b && (b.height < 43.5 || b.width < 43.5)) small.push(`${label} ${Math.round(b.width)}x${Math.round(b.height)}`);
      }
    };
    await check(page.getByRole('navigation', { name: 'Main' }).getByRole('link'), 'nav');
    await check(page.locator('.btn--primary'), 'primary');
    await check(page.locator('.venue-card__actions .btn'), 'venue action');
    expect(small).toEqual([]);
    await gotoReady(page, '/');
    await expect(page.locator('.match-card').first()).toBeVisible();
    const card = await page.locator('.match-card').first().boundingBox();
    expect(card!.height).toBeGreaterThanOrEqual(44);
  });

  test('a signed-in fan sees no Admin or My venue link', async ({ page, context }) => {
    await mockNetwork(context, { persona: FAN });
    await signInAs(context, FAN);
    await gotoReady(page, '/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'Account' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Admin' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'My venue' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Log in' })).toHaveCount(0);
  });
});
