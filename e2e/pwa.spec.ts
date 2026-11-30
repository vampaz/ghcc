import { expect, test } from '@playwright/test';
import { makeSnapshot } from './fixtures/snapshot';

test('serves valid web app manifest, icons, theme-color, and live title badge count', async ({
  page,
  request,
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
      body: JSON.stringify(snapshot),
    });
  });

  await page.goto('/');

  // Head manifest, Apple touch icon, favicons, and theme-color metadata
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/apple-touch-icon.png',
  );
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute(
    'href',
    '/favicon.svg',
  );
  await expect(page.locator('meta[name="theme-color"][data-theme-color="light"]')).toHaveAttribute(
    'content',
    '#ffffff',
  );
  await expect(page.locator('meta[name="theme-color"][data-theme-color="dark"]')).toHaveAttribute(
    'content',
    '#121923',
  );

  // Live title badge matches unsnoozed needs-me PR count
  const needsMeCount = snapshot.pullRequests.filter((pr) => pr.bucket === 'needs-me').length;
  expect(needsMeCount).toBeGreaterThan(0);
  await expect(page).toHaveTitle(`(${needsMeCount}) ghcc — GitHub Command Center`);

  // Verify manifest endpoint returns valid JSON manifest + all referenced icons return 200
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  expect(manifestRes.headers()['content-type']).toMatch(/manifest\+json|application\/json/i);

  const manifest = (await manifestRes.json()) as {
    id: string;
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    shortcuts: Array<{ name: string; url: string }>;
  };

  expect(manifest.id).toBe('/');
  expect(manifest.short_name).toBe('ghcc');
  expect(manifest.start_url).toBe('/');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any')).toBe(
    true,
  );
  expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any')).toBe(
    true,
  );
  expect(
    manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'),
  ).toBe(true);
  expect(manifest.shortcuts.length).toBeGreaterThanOrEqual(3);

  const assetPaths = new Set<string>([
    '/apple-touch-icon.png',
    '/favicon.svg',
    '/favicon.ico',
    ...manifest.icons.map((icon) => icon.src),
  ]);

  for (const assetPath of assetPaths) {
    const res = await request.get(assetPath);
    expect(res.status(), `Expected 200 for ${assetPath}`).toBe(200);
    expect(res.headers()['content-type'], `Expected image MIME for ${assetPath}`).toMatch(
      /^image\//i,
    );
  }

  // Toggling theme updates theme-color meta tags to match the active override
  await page.locator('.settings-trigger-btn').click();
  await page.getByRole('button', { name: /Switch to (light|dark) theme/i }).click();

  const overriddenColor = await page
    .locator('meta[name="theme-color"][data-theme-color="dark"]')
    .getAttribute('content');
  const otherColor = await page
    .locator('meta[name="theme-color"][data-theme-color="light"]')
    .getAttribute('content');
  expect(overriddenColor).toBe(otherColor);
  expect(['#ffffff', '#121923']).toContain(overriddenColor);
});
