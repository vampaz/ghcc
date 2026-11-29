import { expect, test } from '@playwright/test';
import { makePrDetail, makeSnapshot } from './fixtures/snapshot';

test('tracks what just changed across polls and lets users jump straight to the changed PR', async ({
  page,
}) => {
  const snap1 = makeSnapshot({ fetchedAt: '2026-11-29T10:00:00Z' });
  const snap2 = makeSnapshot({
    fetchedAt: '2026-11-29T10:01:00Z',
    pullRequests: snap1.pullRequests.map((pr) =>
      pr.key === 'acme/core-api#101'
        ? {
            ...pr,
            bucket: 'ready',
            blockers: [],
            ci: { state: 'passing', passing: 3, failing: [], pending: 0, hiddenCount: 0 },
            review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
            merge: { state: 'clean', source: 'fresh' },
          }
        : pr,
    ),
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
      headers: { etag: '"e2e-diff-1"' },
      body: JSON.stringify(snap1),
    });
  });

  await page.route('**/api/refresh', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { etag: '"e2e-diff-2"' },
      body: JSON.stringify(snap2),
    });
  });

  await page.route('**/api/pull/acme/core-api/101', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makePrDetail(snap2.pullRequests[0]!)),
    });
  });

  await page.goto('/');
  await expect(page.locator('.recent-changes-strip')).toBeHidden();

  await page.getByRole('button', { name: 'Refresh' }).click();

  const strip = page.locator('.recent-changes-strip');
  await expect(strip).toBeVisible();
  await expect(strip).toContainText('acme/core-api#101 is now ready to merge');

  // Clicking the change opens the inspector for #101
  await strip.locator('.change-btn').first().click();
  await expect(page.locator('.inspector-dialog.open')).toContainText('acme/core-api#101');

  await strip.getByRole('button', { name: 'Clear' }).click();
  await expect(strip).toBeHidden();
});
