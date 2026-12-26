import { expect, test } from '@playwright/test';
import { makePrDetail, makePrView, makeSnapshot } from './fixtures/snapshot';

const pr = makePrView({
  latestCommit: { headline: 'Handle backoff', author: 'leo' },
  latestReview: { state: 'CHANGES_REQUESTED', author: 'ana', submittedAt: '2026-11-24T11:00:00Z' },
});

test('adds repositories progressively and keeps the selected view while loading', async ({
  page,
}) => {
  const snapshot = makeSnapshot();
  const second = Promise.withResolvers<void>();
  const final = Promise.withResolvers<void>();
  const received: (string | undefined)[] = [];
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.route('**/api/snapshot*', async (route) => {
    const headers = route.request().headers();
    expect(headers['x-ghcc-progressive']).toBe('1');
    received.push(headers['if-none-match']);
    const step = received.length;
    if (step > 1) expect(route.request().url()).toContain('?wait=1');
    if (step === 2) await second.promise;
    if (step === 3) {
      await final.promise;
      await route.fulfill({ json: snapshot, headers: { etag: '"done"' } });
      return;
    }
    await route.fulfill({
      headers: { etag: '"' + step + '"', 'x-ghcc-refreshing': '1' },
      json: { ...snapshot, partial: true, pullRequests: snapshot.pullRequests.slice(0, step) },
    });
  });
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/');
  const queue = page.locator('.action-queue .pr-card-trigger');
  await expect(queue).toHaveCount(1);
  const status = page.locator('.freshness-text');
  await expect(status).toContainText('Loading PRs');
  expect(await status.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Activity map' }).click();
  const map = page.locator('.activity-map [data-pr-key]');
  await expect(map).toHaveCount(1);
  await map.first().focus();
  second.resolve();
  await expect(map).toHaveCount(2);
  await expect(map.first()).toBeFocused();
  final.resolve();
  await expect(map).toHaveCount(4);
  await expect(page.locator('.freshness-pill')).not.toContainText('Loading PRs');
  expect(received).toEqual([undefined, '"1"', '"2"']);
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

test('shows every base and all PRs in a single card per repo in keyboard order', async ({
  page,
}) => {
  const pulls = Array.from({ length: 95 }, (_, i) =>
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
  await expect(map.locator('article')).toHaveCount(1);
  await expect(map.locator('.base')).toHaveText('2 bases');
  await expect(map.locator('h3')).toContainText('95');
  await expect(map.locator('[data-pr-key="acme/core-api#2"]')).toContainText('release');
  await expect(map.locator('[data-pr-key]')).toHaveCount(95);
  await expect(map.locator('.event')).toHaveCount(95);
  expect(await map.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('j');
  await expect(map.locator('[data-pr-key="acme/core-api#1"]')).toBeFocused();
  await page.keyboard.press('j');
  await expect(map.locator('[data-pr-key="acme/core-api#2"]')).toBeFocused();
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

test('jumps both ways between visible cross-repo dependencies and distinguishes related PRs', async ({
  page,
}) => {
  const snapshot = makeSnapshot();
  const [api, web, worker, metrics, docs] = snapshot.pullRequests;
  api!.title = 'ENG-442: retry endpoint';
  api!.references = [
    { key: web!.key, relation: 'linked' },
    { key: metrics!.key, relation: 'linked' },
    { key: docs!.key, relation: 'linked' },
  ];
  web!.headRefName = 'ENG-442/retry';
  web!.references = [{ key: api!.key, relation: 'depends-on' }];
  worker!.headRefName = 'ENG-442/backoff';
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/?layout=map');
  const map = page.getByRole('region', { name: 'Activity map' });
  const apiRow = map.locator('[data-pr-key="acme/core-api#101"]');
  const webRow = map.locator('[data-pr-key="acme/web-app#202"]');
  await expect(map.locator('.dependency-line')).toHaveCount(1);
  await expect(map.locator('.connection', { hasText: 'acme/web-app#202' })).toHaveCount(2);
  await expect(map.getByRole('button', { name: 'Linked to acme/docs#404' })).toHaveCount(0);
  await expect(map.getByRole('button', { name: 'Linked to acme/worker#304' })).toBeVisible();
  await expect(map.getByRole('button', { name: 'Shared ENG-442 acme/worker#303' })).toHaveCount(2);
  await map.getByRole('button', { name: 'Blocks acme/web-app#202' }).click();
  await expect(webRow).toBeFocused();
  await expect(webRow).toBeInViewport();
  await map.getByRole('button', { name: 'Depends on acme/core-api#101' }).press('Enter');
  await expect(apiRow).toBeFocused();
  await expect(apiRow).toBeInViewport();
  await page.getByRole('searchbox').fill('retry endpoint');
  await expect(map.locator('[data-pr-key]')).toHaveCount(1);
  await expect(map.locator('.connection')).toHaveCount(0);
  await expect(map.locator('.dependency-line')).toHaveCount(0);
});

test('uses dependency labels on directly linked PRs even without a shared ticket', async ({
  page,
}) => {
  const snapshot = makeSnapshot();
  const [api, web] = snapshot.pullRequests;
  api!.labels = [{ name: 'Depends on FE', color: '000000', description: null }];
  web!.references = [{ key: api!.key, relation: 'linked' }];
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.goto('/?layout=map');
  await expect(page.getByRole('button', { name: 'Depends on acme/web-app#202' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Blocks acme/core-api#101' })).toBeVisible();
});

test('keeps dependency arrows attached to their PRs through layout changes', async ({ page }) => {
  const snapshot = makeSnapshot();
  const [api, web, worker] = snapshot.pullRequests;
  api!.references = [{ key: web!.key, relation: 'blocks' }];
  web!.references = [
    { key: api!.key, relation: 'depends-on' },
    { key: worker!.key, relation: 'depends-on' },
  ];
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.goto('/?layout=map');
  const map = page.getByRole('region', { name: 'Activity map' });
  const lines = map.locator('.dependency-line');
  await expect(lines).toHaveCount(2);

  async function checkPositions() {
    await expect
      .poll(async () =>
        map.evaluate((root) => {
          const rows = Array.from(root.querySelectorAll('[data-pr-key]'));
          return Array.from(root.querySelectorAll('.dependency-line'), (line) => {
            const start = line.querySelector('circle')!.getBoundingClientRect();
            const arrow = line.querySelector('path:last-child')!.getBoundingClientRect();
            return [start, arrow].map((point) =>
              rows
                .find((row) => {
                  const rect = row.getBoundingClientRect();
                  return (
                    point.top >= rect.top && point.bottom <= rect.bottom && point.left > rect.right
                  );
                })
                ?.getAttribute('data-pr-key'),
            );
          });
        }),
      )
      .toEqual([
        ['acme/web-app#202', 'acme/core-api#101'],
        ['acme/web-app#202', 'acme/worker#303'],
      ]);
  }

  await checkPositions();
  const workerRows = map.locator('[data-pr-key^="acme/worker#"]');
  await expect(workerRows.first()).toHaveAttribute('data-pr-key', 'acme/worker#303');
  snapshot.pullRequests[3]!.updatedAt = '2026-11-24T11:30:00Z';
  await page.route('**/api/refresh', (route) => route.fulfill({ json: snapshot }));
  await page.getByRole('button', { name: 'Refresh pull requests' }).click();
  await expect(workerRows.first()).toHaveAttribute('data-pr-key', 'acme/worker#304');
  await checkPositions();
  const ports = await lines
    .locator('circle')
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
  expect(Math.abs(ports[0]! - ports[1]!)).toBeGreaterThan(8);
  await map.locator('[data-pr-key="acme/core-api#101"]').hover();
  await expect(map.locator('.dependency-line.highlighted')).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 680 });
  await map.locator('[data-pr-key="acme/worker#303"]').scrollIntoViewIfNeeded();
  await checkPositions();
  expect(await map.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('filters the map to visible cross-repo dependencies and restores the full queue', async ({
  page,
}) => {
  const snapshot = makeSnapshot();
  const [api, web, worker, metrics] = snapshot.pullRequests;
  api!.title = 'ENG-442: retry endpoint';
  api!.references = [{ key: worker!.key, relation: 'linked' }];
  web!.references = [{ key: api!.key, relation: 'depends-on' }];
  worker!.headRefName = 'ENG-442/backoff';
  worker!.references = [{ key: metrics!.key, relation: 'blocks' }];
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.goto('/?layout=map');
  const map = page.getByRole('region', { name: 'Activity map' });
  const toggle = page.getByRole('button', { name: 'Dependencies only' });
  await expect(map.locator('[data-pr-key]')).toHaveCount(4);
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/deps=1/);
  await expect(map.locator('article')).toHaveCount(2);
  await expect(map.locator('[data-pr-key]')).toHaveCount(2);
  await expect(map.locator('.connection')).toHaveCount(2);
  await expect(map.locator('.dependency-line')).toHaveCount(1);
  await expect(page.locator('.app-footer')).toContainText('2 shown');
  await page.keyboard.press('j');
  await page.keyboard.press('x');
  await page.getByRole('button', { name: 'Select all 2' }).click();
  await expect(map.locator('.pull.checked')).toHaveCount(2);
  await page
    .locator('.bulk-action-bar')
    .getByRole('button', { name: 'Clear', exact: true })
    .click();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(map.locator('[data-pr-key]')).toHaveCount(2);
  await page.keyboard.press('j');
  await page.keyboard.press('j');
  await page.keyboard.press('j');
  await expect(map.locator('[data-pr-key="acme/web-app#202"]')).toBeFocused();
  await page.getByRole('searchbox').fill('retry endpoint');
  await expect(map).toContainText('No cross-repository dependencies');
  await map.getByRole('button', { name: 'Clear filters' }).click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(map.locator('[data-pr-key]')).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await toggle.click();
  await expect(page.locator('.mobile-filters-badge')).toHaveText('1');
  await page.getByRole('button', { name: 'Activity map' }).click();
  await expect(page.locator('.pr-card')).toHaveCount(4);
  await expect(page).not.toHaveURL(/deps=1/);
  await expect(toggle).toHaveCount(0);
  await page.goto('/?layout=map&deps=1&repos=acme%2Fcore-api');
  await expect(map.locator('[data-pr-key]')).toHaveCount(2);
  await expect(map.locator('.dependency-line')).toHaveCount(1);
});

test('adds only direct dependencies outside the selected repos and supports inspection', async ({
  page,
}) => {
  const snapshot = makeSnapshot();
  const [api, web, worker, other, draft] = snapshot.pullRequests;
  web!.references = [
    { key: api!.key, relation: 'depends-on' },
    { key: other!.key, relation: 'linked' },
    { key: draft!.key, relation: 'blocks' },
  ];
  api!.references = [{ key: worker!.key, relation: 'depends-on' }];
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/presets', (route) => route.fulfill({ json: { presets: [] } }));
  await page.route('**/api/pull/acme/core-api/101', (route) =>
    route.fulfill({ json: makePrDetail(api!) }),
  );
  await page.goto('/?layout=map&repos=acme%2Fweb-app');
  const map = page.getByRole('region', { name: 'Activity map' });
  await expect(map.locator('[data-pr-key]')).toHaveCount(2);
  await expect(map.locator('h2')).toHaveText(['acme/web-app', 'acme/core-api']);
  await expect(map.getByText('Linked PRs', { exact: true })).toHaveCount(1);
  await expect(map.locator('.dependency-line')).toHaveCount(1);
  await map.getByRole('button', { name: 'Depends on acme/core-api#101' }).click();
  await expect(map.locator('[data-pr-key="acme/core-api#101"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: api!.title })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('dialog', { name: api!.title })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: /Include drafts/ }).check();
  await expect(map.locator('[data-pr-key]')).toHaveCount(3);
  await expect(map.locator('.dependency-line')).toHaveCount(2);
  await expect(page).toHaveURL(/repos=acme%2Fweb-app&/);
  await page.getByRole('button', { name: 'Activity map' }).click();
  await expect(page.locator('.pr-card')).toHaveCount(1);
  await page.goto('/?layout=map&repos=none');
  await expect(map).toContainText('No pull requests match');
});
