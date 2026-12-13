// Auth screens and role guards (docs/09 sections 3, 5, 6). Sessions are faked in localStorage; every call is mocked.
import { expect, test } from '@playwright/test';
import { ADMIN_GOOGLE, ADMIN_PASSWORD, FAN, gotoReady, mockNetwork, OWNER, signInAs } from './helpers';

test.describe('auth forms', () => {
  test('login and signup render with the Google button and no network side effects', async ({ page, context }) => {
    const c = await mockNetwork(context);
    await gotoReady(page, '/auth/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Forgot password/ })).toBeVisible();
    await gotoReady(page, '/auth/signup');
    await expect(page.getByRole('heading', { level: 1, name: 'Create your account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByText(/12 or more characters/)).toBeVisible();
    expect(c.unexpected).toEqual([]);
  });
});

test.describe('roles', () => {
  test('an owner sees the dashboard with the venue status card and match switches', async ({ page, context }) => {
    await mockNetwork(context, { persona: OWNER, venueRows: [{ id: 'v9', name: 'Mi Bar (Demo)', status: 'pending', sound_default: true, is_demo: true }] });
    await signInAs(context, OWNER);
    await gotoReady(page, '/owner');
    await expect(page.getByRole('heading', { level: 1, name: 'Mi Bar (Demo)' })).toBeVisible();
    await expect(page.getByText('Pending approval')).toBeVisible();
    await expect(page.getByText('Demo', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Your matches' })).toBeVisible();
    const sw = page.getByRole('switch', { name: /We're showing this.*Arsenal vs Bournemouth/ });
    await expect(sw).toBeVisible();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('switch')).toHaveCount(3);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My venue' })).toBeVisible();
  });

  test('a fan on /admin gets the not-admin state', async ({ page, context }) => {
    await mockNetwork(context, { persona: FAN });
    await signInAs(context, FAN);
    await gotoReady(page, '/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
    await expect(page.getByText('This page is for admins.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Waiting for approval' })).toHaveCount(0);
  });

  test('an admin with a password session is asked to sign in with Google', async ({ page, context }) => {
    await mockNetwork(context, { persona: ADMIN_PASSWORD });
    await signInAs(context, ADMIN_PASSWORD);
    await gotoReady(page, '/admin');
    await expect(page.getByText('Sign in with Google to open admin pages')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Waiting for approval' })).toHaveCount(0);
  });

  test('an admin with a Google session gets venues, Featured and add match', async ({ page, context }) => {
    const rows = [
      { id: 'a1', name: 'Pending Pub (Demo)', address: '1 Main St', city: 'Miami', phone: null, website: null, is_demo: true, status: 'pending', is_featured: false, featured_until: null, owner: { display_name: 'Owner One' } },
      { id: 'a2', name: 'Live Lounge (Demo)', address: '2 Main St', city: 'Hialeah', phone: null, website: null, is_demo: true, status: 'approved', is_featured: true, featured_until: null, owner: { display_name: 'Owner Two' } },
    ];
    await mockNetwork(context, { persona: ADMIN_GOOGLE, venueRows: rows });
    await signInAs(context, ADMIN_GOOGLE);
    await gotoReady(page, '/admin');
    await expect(page.getByRole('heading', { level: 2, name: /Waiting for approval \(1\)/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve Pending Pub (Demo)' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'All venues' })).toBeVisible();
    await page.getByRole('button', { name: /Manage/ }).first().click();
    await expect(page.getByRole('switch', { name: /Featured for Live Lounge/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Agent Console' })).toBeVisible();
    await page.getByRole('button', { name: 'Matches', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Add a match by hand' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add match' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admin' })).toBeVisible();
  });
});
