import { defineConfig, devices } from '@playwright/test';

const PORT = 4330;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    // Read-only mode defaults on; e2e specs exercise git write controls.
    storageState: 'e2e/storage-state.json',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && node scripts/start.mjs',
    env: {
      HOST: '127.0.0.1',
      PORT: String(PORT),
      GHCC_SKIP_BOOT_CHECK: '1',
    },
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
