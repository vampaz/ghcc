import { expect, test } from './fixtures/app';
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
  await page.keyboard.press('Escape');
  await expect(page.locator('.inspector-dialog.open')).toHaveCount(0);

  await strip.getByRole('button', { name: 'Clear' }).click();
  await expect(strip).toBeHidden();
});

test('supports two-step arm when green and disarm auto-merge in the PR inspector', async ({
  page,
}) => {
  const snapshot = makeSnapshot();
  const requests: Array<{ enabled: boolean }> = [];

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
      headers: { etag: '"e2e-automerge"' },
      body: JSON.stringify(snapshot),
    });
  });

  await page.route('**/api/pull/acme/core-api/101', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makePrDetail(snapshot.pullRequests[0]!)),
    });
  });

  await page.route('**/api/pull/acme/core-api/101/auto-merge', async (route) => {
    const body = route.request().postDataJSON() as { enabled: boolean };
    requests.push(body);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        autoMerge: body.enabled,
        autoMergeMethod: body.enabled ? 'SQUASH' : null,
      }),
    });
  });

  await page.goto('/');
  await page.locator('.action-queue .pr-card .pr-card-trigger').first().click();

  const inspector = page.locator('.inspector-dialog.open');
  await expect(inspector).toBeVisible();
  await inspector.getByRole('button', { name: 'Auto-merge when green' }).click();
  await inspector.getByRole('button', { name: 'Confirm arm (Squash)' }).click();

  await expect.poll(() => requests.length).toBe(1);
  await expect(inspector).toContainText('Auto-merge armed');
  await expect(page.locator('.action-queue .pr-card').first()).toContainText('auto-merge');

  await inspector.getByRole('button', { name: 'Disarm auto-merge' }).click();
  await expect.poll(() => requests.length).toBe(2);
  await expect(inspector.getByRole('button', { name: 'Auto-merge when green' })).toBeVisible();
});

test('displays reviewer load bottlenecks and highlights lightest-loaded reviewers in picker', async ({
  page,
}) => {
  const base = makeSnapshot();
  const snapshot = makeSnapshot({
    pullRequests: base.pullRequests.map((pr) => {
      if (pr.key === 'acme/core-api#101') {
        return { ...pr, review: { ...pr.review, pending: ['ana'] } };
      }
      if (pr.key === 'acme/worker#303' || pr.key === 'acme/worker#304') {
        return { ...pr, review: { ...pr.review, pending: ['leo'] } };
      }
      return { ...pr, review: { ...pr.review, pending: [] } };
    }),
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
      headers: { etag: '"e2e-load"' },
      body: JSON.stringify(snapshot),
    });
  });

  await page.route('**/api/pull/acme/core-api/101', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makePrDetail(snapshot.pullRequests[0]!)),
    });
  });

  await page.route('**/api/repo/acme/core-api/reviewers', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        repository: 'acme/core-api',
        reviewers: [
          { login: 'leo', kind: 'user', name: 'Leo Busy' },
          { login: 'zoe', kind: 'user', name: 'Zoe Free' },
        ],
      }),
    });
  });

  await page.goto('/');

  const loadPanel = page.locator('.reviewer-load-panel');
  await expect(loadPanel).toBeVisible();
  await expect(loadPanel).toContainText('@leo');
  await expect(loadPanel).toContainText('2 pending');

  // Filtering out acme/worker removes @leo from Reviewer Load while keeping @ana
  await page.locator('.repo-picker-trigger').click();
  const repoDialog = page.getByRole('dialog', { name: 'Filter repositories' });
  await repoDialog
    .locator('.repo-row', { hasText: 'worker' })
    .locator('input[type="checkbox"]')
    .uncheck();
  await expect(loadPanel.locator('.rail-count')).toHaveText('1');
  await expect(loadPanel).toContainText('@ana');
  await expect(loadPanel).not.toContainText('@leo');

  // Restoring all repositories brings @leo back with 2 pending reviews
  await page.locator('#toggle-all-repos').check();
  await page.keyboard.press('Escape');
  await expect(loadPanel.locator('.rail-count')).toHaveText('2');
  await expect(loadPanel).toContainText('@leo');
  await expect(loadPanel).toContainText('2 pending');

  // Clicking @ana in Reviewer Load filters Action Queue to PRs awaiting @ana
  await loadPanel.locator('.load-btn', { hasText: '@ana' }).click();
  await expect(page.locator('.action-queue .pr-card')).toHaveCount(1);
  await expect(page.locator('.action-queue .pr-card')).toContainText('acme/core-api#101');

  // Open inspector and switch to Review tab to check ReviewerPicker shows lightest-loaded reviewer (@zoe) first
  await page.locator('.action-queue .pr-card .pr-card-trigger').first().click();
  const inspector = page.locator('.inspector-dialog.open');
  await inspector.getByRole('tab', { name: /Review/i }).click();
  await inspector.getByRole('button', { name: /Edit reviewers/i }).click();
  const picker = page.locator('.reviewer-picker-popover');
  await expect(picker).toBeVisible();
  await expect(picker.locator('.picker-item').first()).toContainText('@zoe');
  await expect(picker.locator('.picker-item').first()).toContainText('light · 0');
});

test('opens Ship / Deploy Radar dialog and shows unshipped merged PRs with risk labels', async ({
  page,
}) => {
  const snapshot = makeSnapshot();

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
      headers: { etag: '"e2e-radar"' },
      body: JSON.stringify(snapshot),
    });
  });

  await page.route('**/api/ship-radar*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        fetchedAt: '2026-11-29T10:55:00Z',
        repositories: [
          {
            repository: 'acme/core-api',
            defaultBranch: 'master',
            latestShip: {
              kind: 'release',
              name: 'v3.2.0',
              shippedAt: '2026-11-27T10:00:00Z',
              url: 'https://github.com/acme/core-api/releases/tag/v3.2.0',
            },
            unshippedPulls: [
              {
                number: 99,
                title: 'feat: migrate billing schema',
                url: 'https://github.com/acme/core-api/pull/99',
                author: 'alice',
                mergedAt: '2026-11-28T15:00:00Z',
                labels: [{ name: 'Has migration', color: 'f97316' }],
                riskLabels: ['Has migration'],
              },
            ],
            unshippedCount: 1,
            riskCount: 1,
            mode: 'since-release',
          },
        ],
      }),
    });
  });

  await page.goto('/');

  await page.getByRole('button', { name: 'Open release status' }).click();
  const dialog = page.locator('.ship-radar-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('v3.2.0');
  await expect(dialog).toContainText('1 unshipped');
  await expect(dialog).toContainText('Has migration');

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});
