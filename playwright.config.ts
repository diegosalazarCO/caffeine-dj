import { defineConfig } from '@playwright/test';
import { browserOptions } from './tests/e2e/browser.ts';

const PORT = Number(process.env['E2E_PORT'] ?? 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: `http://127.0.0.1:${PORT}`, launchOptions: browserOptions },
  webServer: {
    command: `npm run build && npm run build:harness && node tests/e2e/serve-subpath.ts ${PORT} tests/e2e/dist`,
    url: `http://127.0.0.1:${PORT}/caffeine-dj/`,
    reuseExistingServer: false,
  },
});
