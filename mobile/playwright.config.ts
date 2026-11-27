import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/ui',
  fullyParallel: false,
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: 'http://localhost:8082', viewport: { width: 390, height: 844 },
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx expo start --web --port 8082', url: 'http://localhost:8082',
    reuseExistingServer: !process.env.CI, timeout: 120000,
    env: { CI: '1', BROWSER: 'none' },
  },
});
