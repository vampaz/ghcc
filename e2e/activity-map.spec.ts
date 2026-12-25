import { expect, test } from '@playwright/test';
import { makePrDetail, makePrView, makeSnapshot } from './fixtures/snapshot';

const pr = makePrView({
  latestCommit: { headline: 'Handle backoff', author: 'leo' },
  latestReview: { state: 'CHANGES_REQUESTED', author: 'ana', submittedAt: '2026-11-24T11:00:00Z' },
});

test('maps filtered PRs and opens the existing inspector from activity', async ({ page }) => {
  const snapshot = makeSnapshot();
  snapshot.pullRequests[0] = pr;
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.route('**/api/pull/acme/core-api/101', (route) =>
    route.fulfill({ json: makePrDetail(pr) }),
  );
  await page.goto('/?repos=acme%2Fcore-api');
  const toggle = page.getByRole('button', { name: 'Activity map' });
  await expect(page.locator('.pr-card')).toHaveCount(1);
  await toggle.click();
  const map = page.getByRole('region', { name: 'Activity map' });
  await expect(map.locator('[data-pr-key]')).toHaveCount(1);
  await expect(map.locator('.action')).toHaveText(['Requested changes', 'Committed', 'Opened']);
  await expect(map).toContainText('CI failing');
  await expect(page).toHaveURL(/layout=map/);
  await page.reload();
  const event = map.getByRole('button', { name: /Handle backoff/ });
  await event.click();
  await expect(page.getByRole('dialog', { name: pr.title })).toBeVisible();
  await expect(page).toHaveURL(/pr=acme%2Fcore-api%23101/);
  await page.keyboard.press('Escape');
  await expect(event).toBeFocused();
  await map.locator('[data-pr-key]').press('Enter');
  await expect(page.getByRole('dialog', { name: pr.title })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(map.locator('[data-pr-key]')).toBeFocused();
  await page.getByRole('searchbox').fill('does not match');
  await expect(map).toContainText('No pull requests match');
  await map.getByRole('button', { name: 'Clear filters' }).click();
  await expect(map.locator('[data-pr-key]')).toHaveCount(4);
  await toggle.click();
  await expect(page.locator('.pr-card')).toHaveCount(4);
  await expect(page).not.toHaveURL(/layout=map/);
});

test('keeps large groups, different bases and keyboard navigation in display order', async ({
  page,
}) => {
  const pulls = Array.from({ length: 7 }, (_, i) =>
    makePrView({
      key: `acme/core-api#${i + 1}`,
      number: i + 1,
      baseRefName: i === 1 ? 'release' : 'main',
      title: 'Review changes for a very long branch name',
      headRefName: 'feature/' + 'a'.repeat(90),
    }),
  );
  await page.route('**/api/snapshot', (route) =>
    route.fulfill({ json: makeSnapshot({ pullRequests: pulls }) }),
  );
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?layout=map');
  const map = page.getByRole('region', { name: 'Activity map' });
  await expect(map.locator('article')).toHaveCount(3);
  await expect(map.locator('.base')).toHaveText(['main', 'main', 'release']);
  await expect(map.locator('[data-pr-key]')).toHaveCount(7);
  expect(await map.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('j');
  await expect(map.locator('[data-pr-key="acme/core-api#1"]')).toBeFocused();
  await page.keyboard.press('j');
  await expect(map.locator('[data-pr-key="acme/core-api#3"]')).toBeFocused();
});

test('recovers from a failed snapshot and redraws activity on refresh', async ({ page }) => {
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.route('**/api/snapshot', (route) => route.fulfill({ status: 503 }));
  const pending = makePrView({
    ci: { state: 'pending', passing: 2, pending: 1, failing: [], hiddenCount: 0 },
  });
  let pulls = [pending];
  await page.route('**/api/refresh', (route) =>
    route.fulfill({ json: makeSnapshot({ pullRequests: pulls }) }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?layout=map');
  const map = page.getByRole('region', { name: 'Activity map' });
  await expect(map).toContainText('HTTP 503');
  await expect(map.getByRole('button', { name: 'Retry' })).toBeVisible();
  await map.getByRole('button', { name: 'Retry' }).click();
  await expect(map).toContainText('Checking 2/3');
  await expect(map.locator('.event')).toHaveCount(1);
  pulls = [pr];
  await page.getByRole('button', { name: 'Refresh pull requests' }).click();
  await expect(map.locator('.event')).toHaveCount(3);
  await expect(map).toContainText('CI failing');
  pulls = [];
  await page.getByRole('button', { name: 'Refresh pull requests' }).click();
  await expect(map).toContainText('No open pull requests');
});
