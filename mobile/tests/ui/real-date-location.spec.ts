import { test, expect } from '@playwright/test';

test.use({ timezoneId: 'Asia/Jakarta' });

test('journal calendar follows the actual month and allows all six weeks', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
  await page.goto('/?screen=Hwy2r');
  await expect(page.locator('[data-testid="pen-KUcwf"]:visible')).toHaveText('Sun, 29 Nov 2026');
  await page.getByTestId('pen-HGLI9').click();
  await expect(page.getByTestId('pen-h4uTv')).toHaveText('November 2026');
  await expect(page.getByTestId('pen-calendar-2026-11-30')).toBeVisible();
  await page.getByTestId('pen-calendar-2026-11-01').click();
  await expect(page.locator('[data-testid="pen-KUcwf"]:visible')).toHaveText('Sun, 1 Nov 2026');
  await page.locator('[data-testid="pen-HGLI9"]:visible').click();
  await page.locator('[data-testid="pen-KjoyE"]:visible').click();
  await expect(page.locator('[data-testid="pen-h4uTv"]:visible')).toHaveText('October 2026');
  await expect(page.locator('[data-testid="pen-calendar-2026-10-31"]:visible')).toBeVisible();
});

test('choosing a plan location does not change the home location', async ({ page }) => {
  await page.goto('/?screen=W0LVzV');
  await page.getByTestId('pen-lKKwE').click();
  const picker = page.frameLocator('iframe[title="Choose location on map"]');
  await expect.poll(() => picker.locator('body').evaluate(() => (window as any).mapReady), { timeout: 15000 }).toBe(true);
  await picker.locator('body').evaluate(() => window.parent.postMessage(JSON.stringify({ latitude: -7.25, longitude: 112.75 }), '*'));
  await expect(page.getByTestId('pen-AEibh')).toHaveText('-7.2500');
  await page.getByTestId('pen-FqIUf').click();
  await expect(page.locator('[data-testid="pen-rlIEg"]:visible')).toHaveText('-7.2500, 112.7500');
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.locator('[data-testid="pen-eyGzb"]:visible')).toHaveText('Kebayoran Baru, Jakarta Selatan');
});

test('GPS selection sends its real coordinates to the forecast service', async ({ page, context }, info) => {
  const email = 'location@example.org';
  const profile = { name: 'Test', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [], activeStart: '', activeEnd: '', departStart: '', departEnd: '', returnStart: '', returnEnd: '' }, sessions: [], plans: [], exposure: false, adapt: false, hidePattern: false, notifications: [], briefAt: '07:00', quietStart: '22:00', quietEnd: '06:00', widgetCity: true, widgetActivity: null, hiddenGear: [], checkedGear: { day: '', ids: [] }, timer: null };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -7.25, longitude: 112.75, accuracy: 25 });
  await context.addInitScript(({ email, profile }) => { if (window.top === window) localStorage.setItem('aeriva:profile:v1', JSON.stringify({ email, profiles: { [email]: profile } })); }, { email, profile });
  let forecastQuery = '';
  let revision = 0;
  await context.route('https://apayapapaya.stei.site/**', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname.endsWith('/auth/login')) return route.fulfill({ json: { access_token: 'test-token', token_type: 'bearer', expires_in: 3600 } });
    if (url.pathname.endsWith('/user-data')) return route.fulfill({ json: request.method() === 'GET' ? { revision: 0, data: null } : { revision: ++revision } });
    if (url.pathname.endsWith('/planning-data')) { forecastQuery = url.search; return route.fulfill({ json: { periods: [], warning_status: 'unavailable', warnings: [], generated_at: new Date().toISOString() } }); }
    if (url.pathname.endsWith('/recommendations')) return route.fulfill({ json: { status: 'insufficient_data', recommended_period: null, message: 'No recommendation', reasons: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('example-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByTestId('pen-eyGzb').click();
  await page.getByTestId('pen-A9qEBy').click();
  await expect(page.getByTestId('pen-Pd1LT')).toHaveText('-7.2500, 112.7500');
  await expect.poll(() => forecastQuery).toContain('lat=-7.25');
  await expect.poll(() => forecastQuery).toContain('lon=112.75');
  await page.getByTestId('pen-aWTNA').click();
  await expect(page.locator('[data-testid="pen-eyGzb"]:visible')).toHaveText('-7.2500, 112.7500');
  await page.locator('[data-testid="pen-eyGzb"]:visible').click();
  await page.locator('[data-testid="pen-BMWIb"]:visible').click();
  const picker = page.frameLocator('iframe[title="Choose location on map"]');
  await expect(picker.locator('body')).toBeVisible();
  await expect.poll(() => picker.locator('body').evaluate(() => (window as any).mapReady), { timeout: 15000 }).toBe(true);
  await page.screenshot({ path: info.outputPath('location-map.png') });
  await picker.locator('canvas').click({ position: { x: 110, y: 300 } });
  await expect(page.getByTestId('pen-AEibh')).not.toHaveText('-7.2500');
  await picker.locator('body').evaluate(() => window.parent.postMessage(JSON.stringify({ latitude: -6.9175, longitude: 107.6191 }), '*'));
  await expect(page.getByTestId('pen-AEibh')).toHaveText('-6.9175');
  await page.getByTestId('pen-FqIUf').click();
  await page.locator('[data-testid="pen-aWTNA"]:visible').click();
  await expect.poll(() => forecastQuery).toContain('lat=-6.9175');
  await expect.poll(() => forecastQuery).toContain('lon=107.6191');
});
