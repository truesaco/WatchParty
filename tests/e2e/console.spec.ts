// Agent Console, v1 disabled state (docs/09 section 7, D20). /api/agent-* is mocked; the counters prove no request leaves.
import { expect, test } from '@playwright/test';
import { ADMIN_GOOGLE, agentList, gotoReady, mockNetwork, signInAs } from './helpers';

test.describe('agent console (chat and approve off)', () => {
  test('shows 14 cards, the deploy meter, both banners, and disabled controls send nothing', async ({ page, context }) => {
    const c = await mockNetwork(context, { persona: ADMIN_GOOGLE });
    await signInAs(context, ADMIN_GOOGLE);
    await gotoReady(page, '/admin/agents');
    await expect(page.getByRole('heading', { level: 1, name: 'Agent Console' })).toBeVisible();

    await expect(page.getByText('Chat is off: no Claude API key')).toBeVisible();
    await expect(page.getByText('Approve is off: no GitHub token')).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Deploys this month' })).toBeVisible();
    await expect(page.getByText('7 of 10 deploys left this month')).toBeVisible();
    await expect(page.getByText('Approve stops after 8 deploys.')).toBeVisible();
    await expect(page.getByText('Counting approvals only: deploy log not verified')).toBeVisible();
    await expect(page.locator('meter')).toHaveAttribute('value', '3');

    await expect(page.getByText('14 agents')).toBeVisible();
    const cards = page.locator('article.agent-card');
    await expect(cards).toHaveCount(14);
    const one = cards.first();
    await expect(one.getByRole('heading', { level: 3 })).toHaveText('Agent Name 1');
    await expect(one.getByText('Model: opus')).toBeVisible();
    await expect(one.getByText('Personality sentence 1.')).toBeVisible();
    await expect(one.getByText('Skills')).toBeVisible();
    await expect(one.getByRole('listitem').filter({ hasText: 'quality-gates-testing' })).toHaveCount(1);

    const message = page.getByLabel('Message');
    const send = page.getByRole('button', { name: 'Send' });
    const approve = page.getByRole('button', { name: 'Approve', exact: true });
    for (const el of [message, send, approve, page.getByLabel('Agent', { exact: true })]) {
      await expect(el).toHaveAttribute('aria-disabled', 'true');
      await expect(el).toHaveAttribute('aria-describedby', /console-(chat|approve)-off/);
    }
    await expect(message).toHaveAttribute('readonly', '');
    await expect(send).not.toHaveAttribute('disabled', /.*/);
    await message.focus(); // still focusable: the reason stays in the focus order
    await expect(message).toBeFocused();
    await message.pressSequentially('hello', { delay: 0 }).catch(() => undefined);
    await expect(message).toHaveValue('');
    // force: Playwright treats aria-disabled as not actionable; a real user can still tap it
    await send.click({ force: true });
    await approve.click({ force: true });
    await page.getByLabel('Message').press('Enter');
    await page.waitForTimeout(300);
    expect(c.agentChat).toBe(0);
    expect(c.agentApprove).toBe(0);
    expect(c.unexpected).toEqual([]);
  });

  test('a paused deploy budget keeps Approve off, in words', async ({ page, context }) => {
    await mockNetwork(context, {
      persona: ADMIN_GOOGLE,
      agentList: agentList({ features: { chat: true, approve: true }, deploys: { used: 8, limit: 10, stop_at: 8, source: 'deploy_log', credits_over_80: false } }),
    });
    await signInAs(context, ADMIN_GOOGLE);
    await gotoReady(page, '/admin/agents');
    await expect(page.getByText('Approve is paused for this month.')).toBeVisible();
    await expect(page.getByText('Counting approvals only')).toHaveCount(0);
    await expect(page.getByText('Chat is off: no Claude API key')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveAttribute('aria-disabled', 'true');
  });
});
