import { defineConfig } from '@playwright/test';

const liveMode = process.env.AERIVA_UI_LIVE === '1';
const testUrl = 'http://localhost:8082';

export default defineConfig({
  testDir: './tests/ui',
  testMatch: liveMode ? 'live.spec.ts' : 'design.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: testUrl, viewport: { width: 390, height: 844 },
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx expo start --web --port 8082', url: testUrl,
    reuseExistingServer: false, timeout: 120000,
    env: { CI: '1', BROWSER: 'none', EXPO_PUBLIC_USE_MOCKS: liveMode ? '0' : '1',
      ...(liveMode ? { EXPO_PUBLIC_AERIVA_BASE_URL: testUrl, EXPO_PUBLIC_INTEGRATION_URL: testUrl } : {}) },
  },
});
