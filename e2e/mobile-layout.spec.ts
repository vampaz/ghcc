import { expect, test, type Browser, type Page } from '@playwright/test';
import { makePrDetail, makeSnapshot } from './fixtures/snapshot';

const BASE_URL = 'http://127.0.0.1:4330';
const VIEWPORT = { width: 390, height: 844 };

async function mockApp(page: Page) {
  const snapshot = makeSnapshot();
  await page.route('**/api/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/snapshot') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { etag: '"mobile-layout"' },
        body: JSON.stringify(snapshot),
      });
      return;
    }
    const match = /^\/api\/pull\/([^/]+)\/([^/]+)\/(\d+)$/.exec(pathname);
    if (match && route.request().method() === 'GET') {
      const key = `${decodeURIComponent(match[1]!)}/${decodeURIComponent(match[2]!)}#${match[3]}`;
      const pr = snapshot.pullRequests.find((item) => item.key === key);
      if (pr) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makePrDetail(pr)),
        });
        return;
      }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/');
  await expect(page.getByText('fix: stabilize retry loop').first()).toBeVisible();
}

async function openAt(browser: Browser, width: number, height: number) {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await mockApp(page);
  return { context, page };
}

async function visibleTargets(page: Page, root: string) {
  return page.evaluate((rootSelector) => {
    const root = document.querySelector(rootSelector);
    if (!root) return [];
    const selectors =
      'button, select, a[href], summary, input:not([type="checkbox"]):not([type="radio"]), textarea, [role="button"], [role="tab"]';
    const out: string[] = [];
    for (const el of Array.from(root.querySelectorAll(selectors))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.closest('.visually-hidden')) continue;
      if (r.width < 44 || r.height < 44) {
        const cls =
          typeof (el as HTMLElement).className === 'string'
            ? (el as HTMLElement).className.split(/\s+/).filter(Boolean).slice(0, 3).join('.')
            : '';
        const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 22);
        out.push(
          `${el.tagName.toLowerCase()}.${cls}[${text}] ${Math.round(r.width)}x${Math.round(r.height)}`,
        );
      }
    }
    return out;
  }, root);
}

test.describe('mobile layout', () => {
  test.use({ viewport: VIEWPORT, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

  test('compact header, select, and sticky section navigation', async ({ page }) => {
    await mockApp(page);

    const headerHeight = await page
      .locator('.app-header')
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(headerHeight).toBeLessThan(150);

    await expect(page.locator('.compact-kpis')).toBeVisible();
    await expect(page.locator('#pr-view')).toBeVisible();
    await expect(page.locator('.filter-group')).toBeHidden();
    expect(await page.locator('#pr-search').evaluate((el) => getComputedStyle(el).fontSize)).toBe(
      '16px',
    );
    expect(
      await page
        .locator('.compact-kpis .kpi-strip')
        .evaluate((el) => el.getBoundingClientRect().height),
    ).toBeLessThan(60);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      VIEWPORT.width,
    );

    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const sticky = await page.evaluate(() => {
      const header = document.querySelector('.app-header');
      const switcher = document.querySelector('.mobile-section-switcher');
      return {
        headerBottom: header ? Math.round(header.getBoundingClientRect().bottom) : null,
        switcherTop: switcher ? Math.round(switcher.getBoundingClientRect().top) : null,
      };
    });
    expect(sticky.headerBottom).not.toBeNull();
    expect(sticky.switcherTop).toBe(sticky.headerBottom);

    await page.evaluate(() => window.scrollTo(0, 600));
    await page.evaluate(() => document.querySelector('#action-queue')?.scrollIntoView());
    await page.waitForTimeout(100);
    const anchor = await page.evaluate(() => {
      const target = document.querySelector('#action-queue');
      const switcher = document.querySelector('.mobile-section-switcher');
      return {
        top: target ? Math.round(target.getBoundingClientRect().top) : null,
        stickyBottom: switcher ? Math.round(switcher.getBoundingClientRect().bottom) : null,
      };
    });
    expect(anchor.top).not.toBeNull();
    expect(anchor.stickyBottom).not.toBeNull();
    expect(anchor.top!).toBeGreaterThanOrEqual(anchor.stickyBottom! - 1);

    await page.getByRole('button', { name: /Waiting on Others/i }).click();
    await expect(page.locator('.bucket-chip')).toBeVisible();
    const searchBox = await page.locator('#pr-search').boundingBox();
    const filtersBox = await page.getByRole('button', { name: 'Filters' }).boundingBox();
    expect(searchBox).not.toBeNull();
    expect(filtersBox).not.toBeNull();
    expect(searchBox!.width).toBeGreaterThanOrEqual(80);
    expect(searchBox!.x + searchBox!.width).toBeLessThanOrEqual(filtersBox!.x + 1);

    await page.locator('#pr-view').selectOption('review');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      VIEWPORT.width,
    );
  });

  test('bulk actions are reachable and the inspector is full-screen', async ({ page }) => {
    await mockApp(page);
    await page.locator('.pr-card').first().locator('input.pr-select-checkbox').check();

    const bar = page.locator('.bulk-action-bar');
    await expect(bar).toBeVisible();
    const box = await bar.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(VIEWPORT.height);
    expect(box!.y).toBeGreaterThan(VIEWPORT.height / 2);
    await expect(bar).toHaveCSS('position', 'fixed');
    expect(await visibleTargets(page, '.bulk-action-bar')).toEqual([]);
    const bulkHeightVar = await page
      .locator('.dashboard-shell')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--bulk-bar-height').trim());
    expect(Number.parseFloat(bulkHeightVar)).toBeGreaterThan(0);

    await page.getByText('fix: stabilize retry loop').first().click();
    await expect(page.locator('.inspector-inline')).toBeVisible();
    await expect(bar).toBeHidden();

    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    const tabs = await page.locator('.inspector-inline .inspector-tablist').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(tabs.scrollWidth).toBeLessThanOrEqual(tabs.clientWidth + 1);
    expect(await visibleTargets(page, '.inspector-inline')).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(page.locator('.inspector-inline')).toHaveCount(0);
    await expect(page.locator('.pr-card-trigger').first()).toBeFocused();
  });

  test('opens one inspector from Ready & Wait and restores focus', async ({ page }) => {
    await mockApp(page);
    await page.getByRole('button', { name: /Ready & Wait/ }).click();
    const readyButton = page.getByRole('button', { name: /feat: dark theme tokens/i });
    await readyButton.click();
    await expect(page.locator('.inspector-inline')).toHaveCount(1);
    await expect(page.locator('#inspector-inline-title')).toHaveText('feat: dark theme tokens');
    await page.keyboard.press('Escape');
    await expect(page.locator('.inspector-inline')).toHaveCount(0);
    await expect(readyButton).toBeFocused();
  });

  test('closes the inspector and unlocks scroll when the open PR disappears', async ({ page }) => {
    await mockApp(page);
    await page.getByText('fix: stabilize retry loop').first().click();
    await expect(page.locator('.inspector-inline')).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const snapshot = makeSnapshot();
    const remaining = {
      ...snapshot,
      fetchedAt: new Date(Date.now() + 1000).toISOString(),
      pullRequests: snapshot.pullRequests.filter((pr) => pr.key !== 'acme/core-api#101'),
    };
    await page.route('**/api/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { etag: '"removed-pr"' },
        body: JSON.stringify(remaining),
      });
    });
    await page.keyboard.press('r');

    await expect(page.locator('.inspector-inline')).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
    await expect(page.locator('.dashboard-shell')).not.toHaveClass(/compact-inspector-open/);
    await expect(page.getByRole('button', { name: /Queue/ })).toBeFocused();
  });

  test('filters and settings controls meet touch requirements', async ({ page }) => {
    await mockApp(page);
    await page.getByRole('button', { name: 'Filters' }).click();
    await expect(page.locator('.secondary-filters')).toBeVisible();
    expect(await visibleTargets(page, '.secondary-filters')).toEqual([]);
    await page.getByRole('button', { name: /Menu .* dashboard settings/i }).click();
    await expect(page.locator('.header-settings-popover')).toBeVisible();
    expect(await visibleTargets(page, '.header-settings-popover')).toEqual([]);
  });

  test('palette controls meet touch and zoom requirements', async ({ page }) => {
    await mockApp(page);
    await page.keyboard.press('Meta+k');
    await expect(page.locator('.command-palette-dialog')).toBeVisible();
    expect(
      await page.locator('.palette-input').evaluate((el) => getComputedStyle(el).fontSize),
    ).toBe('16px');
    expect(await visibleTargets(page, '.command-palette-dialog')).toEqual([]);
  });
});

test.describe('compact layout widths', () => {
  test('320px, 768px and landscape stay within budget', async ({ browser }) => {
    for (const [width, height] of [
      [320, 568],
      [768, 1024],
      [844, 390],
    ] as const) {
      const { context, page } = await openAt(browser, width, height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const headerHeight = await page
        .locator('.app-header')
        .evaluate((el) => el.getBoundingClientRect().height);
      expect(headerHeight).toBeLessThan(160);
      expect(
        await page.locator('.freshness-pill').evaluate((el) => el.getBoundingClientRect().height),
      ).toBeLessThan(40);
      await expect(page.locator('.compact-kpis')).toBeVisible();
      expect(await page.locator('.compact-kpis .kpi-tile').count()).toBeGreaterThan(0);
      if (width <= 640) {
        await expect(page.locator('#pr-view')).toBeVisible();
        await expect(page.locator('.filter-group')).toBeHidden();
        if (width === 320) {
          await page.getByText('fix: stabilize retry loop').first().click();
          await expect(page.locator('.inspector-inline')).toBeVisible();
          const tabMetrics = await page
            .locator('.inspector-inline .inspector-tablist')
            .evaluate((el) => ({
              boxWidth: Math.round(el.getBoundingClientRect().width),
              scrollWidth: el.scrollWidth,
              clientWidth: el.clientWidth,
              overflowX: getComputedStyle(el).overflowX,
            }));
          expect(tabMetrics.boxWidth).toBeLessThanOrEqual(width);
          expect(tabMetrics.overflowX).toBe('auto');
          expect(tabMetrics.scrollWidth).toBeGreaterThan(tabMetrics.clientWidth);
          await page.keyboard.press('Escape');
        }
        await page.locator('#pr-view').selectOption('review');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
        if (width === 320) {
          const switcher = await page
            .locator('.mobile-section-switcher')
            .evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
          expect(switcher.scrollWidth).toBeLessThanOrEqual(switcher.clientWidth + 1);
        }
      } else {
        await expect(page.locator('#pr-view')).toBeHidden();
        await expect(page.locator('.filter-group')).toBeVisible();
        await expect(page.locator('.mobile-total-summary')).toBeVisible();
        await page.getByText('fix: stabilize retry loop').first().click();
        await expect(page.locator('.inspector-inline')).toBeVisible();
        await expect(page.locator('.inspector-dialog')).toHaveCount(0);
      }
      await context.close();
    }
  });

  test('keeps the classic scrollbar gutter while the compact inspector is open', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      viewport: { width: 1000, height: 800 },
    });
    const page = await context.newPage();
    await mockApp(page);
    const before = await page.evaluate(() => ({
      headerRight: Math.round(
        document.querySelector('.app-header')?.getBoundingClientRect().right ?? 0,
      ),
      scrollbarWidth: window.innerWidth - document.documentElement.clientWidth,
    }));
    await page.getByText('fix: stabilize retry loop').first().click();
    await expect(page.locator('.inspector-inline')).toBeVisible();
    const during = await page.evaluate(() =>
      Math.round(document.querySelector('.app-header')?.getBoundingClientRect().right ?? 0),
    );
    if (before.scrollbarWidth > 0) {
      expect(during).toBe(before.headerRight);
    }
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await context.close();
  });

  test('keeps landscape settings inside the viewport', async ({ browser }) => {
    const { context, page } = await openAt(browser, 844, 390);
    await page.getByRole('button', { name: /Menu .* dashboard settings/i }).click();
    const popover = await page.locator('.header-settings-popover').boundingBox();
    expect(popover).not.toBeNull();
    expect(popover!.y).toBeGreaterThanOrEqual(0);
    expect(popover!.y + popover!.height).toBeLessThanOrEqual(390);
    expect(
      await page
        .locator('.header-settings-popover')
        .evaluate((el) => getComputedStyle(el).overflowY),
    ).toBe('auto');
    await context.close();
  });
});

test.describe('desktop layout', () => {
  test('keeps the header KPIs and drawer inspector from 1024px', async ({ browser }) => {
    for (const width of [1024, 1280]) {
      const context = await browser.newContext({
        baseURL: BASE_URL,
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await mockApp(page);
      await expect(page.locator('.header-kpis .kpi-tile').first()).toBeVisible();
      await expect(page.locator('.compact-kpis')).toHaveCount(0);
      await page.getByText('fix: stabilize retry loop').first().click();
      await expect(page.locator('.inspector-dialog')).toBeVisible();
      await expect(page.locator('.inspector-inline')).toHaveCount(0);
      await context.close();
    }
  });
});
