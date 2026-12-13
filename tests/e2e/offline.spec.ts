// Kai's offline cases (b) and (d), doc 04 section 4.1 / doc 07. Needs the service worker, so this file turns it on.
import { expect, test } from '@playwright/test';
import { mockNetwork } from './helpers';

test.use({ serviceWorkers: 'allow' });

async function controlled(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // First load is not controlled until it claims; reload once online so the shell is served by the SW.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
  await expect
    .poll(() => page.evaluate(async () => (await caches.keys()).length > 0 && !!(await caches.match('/offline.html', { ignoreSearch: true }))), { timeout: 15_000 })
    .toBe(true);
}

test.describe('offline', () => {
  test('(b) after one online load, / reloads offline to the app shell', async ({ page, context }) => {
    await mockNetwork(context);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeVisible();
    await controlled(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeVisible();
    await expect(page.getByText("You're offline", { exact: false }).first()).toBeVisible();
  });

  test('(d) /auth/login offline shows "You\'re offline" and no form, never the cached shell', async ({ page, context }) => {
    await mockNetwork(context);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeVisible();
    await controlled(page);
    await context.setOffline(true);
    await page.goto('/auth/login');
    await expect(page.getByRole('heading', { name: "You're offline" })).toBeVisible();
    await expect(page.getByText('Signing in needs a connection')).toBeVisible();
    await expect(page.getByLabel('Password')).toHaveCount(0);
    await context.setOffline(false);
    // No auth or Supabase URL in Cache Storage (doc 04 section 4.1)
    const urls = await page.evaluate(async () => {
      const out: string[] = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url);
      return out;
    });
    expect(urls.filter((u) => /\/auth\/|supabase\.co/.test(u) && !u.endsWith('/offline.html'))).toEqual([]);
  });
});
