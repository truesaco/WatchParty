// "Near me" (D25) on the phone projects. Playwright supplies the position and the permission; nothing leaves the
// sandbox. The position is near Las Olas (Fort Lauderdale), so the Featured Miami bar is NOT first.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { gotoReady, mockNetwork } from './helpers';

const names = (page: Page) => page.getByRole('heading', { level: 3 }).allTextContents();

async function axe(page: Page) {
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
}

test.describe('Near me granted', () => {
  test.use({ geolocation: { latitude: 26.12, longitude: -80.14 }, permissions: ['geolocation'] });

  test('sorts by distance, shows miles, keeps the Featured badge, and keeps the position off the URL and storage', async ({ page, context }) => {
    const c = await mockNetwork(context);
    await gotoReady(page, '/match/m-epl-1');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);
    expect(await names(page)).toEqual(['La Cancha Social (Demo)', 'Calle Ocho Pub (Demo)', 'Las Olas Taproom (Demo)']);
    const btn = page.getByRole('button', { name: 'Near me' });
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status').filter({ hasText: 'Sorted by distance from you' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText('Las Olas Taproom (Demo)');
    expect(await names(page)).toEqual(['Las Olas Taproom (Demo)', 'La Cancha Social (Demo)', 'Calle Ocho Pub (Demo)']);
    await expect(page.locator('article', { hasText: 'Las Olas Taproom' }).getByText(/^0\.\d mi$/)).toBeVisible();
    await expect(page.locator('article', { hasText: 'La Cancha Social' }).getByText(/^2\d mi$/)).toBeVisible();
    await expect(page.locator('article', { hasText: 'La Cancha Social' }).getByText('Featured', { exact: true })).toBeVisible();
    await expect(page.locator('article', { hasText: 'Calle Ocho' }).getByText(/ mi$/)).toHaveCount(0); // no coordinates
    await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible();
    await axe(page);
    // the position goes nowhere
    expect(page.url()).not.toMatch(/26\.12|80\.14|lat|lng/i);
    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
    expect(stored).not.toMatch(/26\.12|80\.14/);
    // the city filter still works with location on
    await page.getByLabel('City').selectOption('Miami');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(2);
    expect((await names(page))[0]).toBe('La Cancha Social (Demo)');
    // tap again: back to the server order, no distances
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await page.getByLabel('City').selectOption('');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);
    expect(await names(page)).toEqual(['La Cancha Social (Demo)', 'Calle Ocho Pub (Demo)', 'Las Olas Taproom (Demo)']);
    await expect(page.getByText(/\d mi$/)).toHaveCount(0);
    expect(c.unexpected).toEqual([]);
  });
});

test.describe('Near me denied', () => {
  test.use({ permissions: [] }); // headless Chromium: no grant means the request is denied

  test('shows a friendly message and the city filter keeps working', async ({ page, context }) => {
    const c = await mockNetwork(context);
    await gotoReady(page, '/match/m-epl-1');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);
    const btn = page.getByRole('button', { name: 'Near me' });
    await btn.click();
    await expect(page.getByRole('status').filter({ hasText: "Location is off, so we can't sort by distance. You can still pick a city." })).toBeVisible();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(await names(page)).toEqual(['La Cancha Social (Demo)', 'Calle Ocho Pub (Demo)', 'Las Olas Taproom (Demo)']);
    await expect(page.getByText(/\d mi$/)).toHaveCount(0);
    await page.getByLabel('City').selectOption('Fort Lauderdale');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 3 })).toHaveText('Las Olas Taproom (Demo)');
    await axe(page);
    expect(c.unexpected).toEqual([]);
  });
});
