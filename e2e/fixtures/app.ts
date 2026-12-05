import { expect, test as base, type Page } from '@playwright/test';

/**
 * Test with git write controls enabled before any app script runs.
 * Read-only state lives in sessionStorage, which Playwright's storageState cannot seed.
 */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      window.sessionStorage.setItem('ghcc:read-only', '0');
    });
    await use(page);
  },
});

export { expect };
export type { Page };
