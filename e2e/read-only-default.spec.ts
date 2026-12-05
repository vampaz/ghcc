import { expect, test } from '@playwright/test';
import { makePrView, makeSnapshot } from './fixtures/snapshot';

// Uses the base test on purpose: the shared e2e fixture seeds write-enabled sessionStorage.
test('starts read-only and blocks git write controls', async ({ page }) => {
  const behind = makePrView({
    key: 'acme/web-app#202',
    repo: 'web-app',
    repository: 'acme/web-app',
    number: 202,
    title: 'feat: dark theme tokens',
    url: 'https://github.com/acme/web-app/pull/202',
    bucket: 'ready',
    myAction: 'merge',
    blockers: ['behind-base'],
    ci: { state: 'passing', passing: 3, failing: [], pending: 0, hiddenCount: 0 },
    review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
    merge: { state: 'behind', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
    blockerSummary: 'CI passing ✓ · behind base · Approved ✓',
  });
  const snapshot = makeSnapshot({
    counts: { needsMe: 0, ready: 1, waiting: 0, draft: 0 },
    pullRequests: [behind],
  });

  await page.route('**/api/**', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unmocked API route' }),
    });
  });
  await page.route('**/api/presets', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ presets: [] }),
    });
  });
  await page.route('**/api/snapshot', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { etag: '"read-only"' },
      body: JSON.stringify(snapshot),
    });
  });

  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && !request.url().includes('/api/refresh')) {
      writes.push(request.url());
    }
  });

  await page.goto('/');

  const toggle = page.getByRole('button', { name: 'Toggle read-only mode' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toContainText('Read-only');

  const card = page.locator('.action-queue .pr-card', { hasText: 'acme/web-app#202' });
  const sync = card.locator('.sync-btn');
  await expect(sync).toHaveAttribute('aria-disabled', 'true');
  // The control is aria-disabled rather than natively disabled, so force the
  // click to prove the handler still refuses to write.
  await sync.click({ force: true });
  await expect.poll(() => writes).toEqual([]);
});
