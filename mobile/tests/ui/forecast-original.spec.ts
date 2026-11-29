import { test, expect } from '@playwright/test';

test('original forecast cards and detail screens use backend readings', async ({ context, page }, info) => {
  const email = 'view@example.org';
  const profile = { name: 'Test', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [], activeStart: '', activeEnd: '', departStart: '', departEnd: '', returnStart: '', returnEnd: '' }, sessions: [], plans: [], exposure: false, adapt: false, hidePattern: false, notifications: [], briefAt: '07:00', quietStart: '22:00', quietEnd: '06:00', widgetCity: true, widgetActivity: null, hiddenGear: [], checkedGear: { day: '', ids: [] }, timer: null };
  await context.addInitScript(({ email, profile }) => localStorage.setItem('aeriva:profile:v1', JSON.stringify({ email, profiles: { [email]: profile } })), { email, profile });
  const start = Math.floor(Date.now() / 3600000) * 3600000;
  const periods = Array.from({ length: 96 }, (_, i) => ({ start: new Date(start + i * 3600000).toISOString(), end: new Date(start + (i + 1) * 3600000).toISOString(), indicators: [
    { type: 'us_aqi', value: 42, unit: 'index' }, { type: 'pm2_5', value: 12, unit: 'µg/m³' },
    { type: 'apparent_temperature', value: 28, unit: '°C' }, { type: 'uv_index', value: 2, unit: 'index' },
    { type: 'rain_amount', value: 0.4, unit: 'mm' }, { type: 'precipitation_probability', value: 25, unit: '%' },
  ], levels: { air: 0, heat: 1, uv: 0, rain: 0 } }));
  await context.route('https://apayapapaya.stei.site/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { access_token: 'test-token', token_type: 'bearer', expires_in: 3600 } });
    if (path.endsWith('/user-data')) return route.fulfill({ json: route.request().method() === 'GET' ? { revision: 0, data: null } : { revision: 1 } });
    if (path.endsWith('/planning-data')) return route.fulfill({ json: { generated_at: new Date().toISOString(), timezone: 'UTC', warning_status: 'unavailable', warnings: [], periods } });
    if (path.endsWith('/recommendations')) return route.fulfill({ json: { status: 'insufficient_data', recommended_period: null, message: 'Not enough data', reasons: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('example-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByTestId('pen-VkQQl')).toHaveText('42');
  await expect(page.getByTestId('pen-lSyBI')).toHaveText('Good');
  await expect(page.getByTestId('pen-u2kM1')).toBeVisible();
  await expect(page.getByTestId('pen-mNuqu')).toBeVisible();
  await page.getByTestId('pen-sq6ow').click();
  await expect(page.getByTestId('pen-VkQQl')).toHaveText('42');
  await page.getByTestId('pen-A2cpq').click();
  await page.screenshot({ path: info.outputPath('home-live.png') });
  await page.getByTestId('pen-LgLGQ').click();
  await expect(page.getByTestId('pen-XOcQZ')).toHaveText('42');
  await expect(page.getByTestId('pen-jncgl')).toHaveText('GOOD');
  await expect(page.getByTestId('pen-tfbaJ')).toBeVisible();
  await page.screenshot({ path: info.outputPath('air-live.png') });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByTestId('pen-jjBQd').click();
  await expect(page.getByTestId('pen-RYnC2')).toHaveText('28°C');
  await page.screenshot({ path: info.outputPath('heat-live.png') });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByTestId('pen-ZAlVU').click();
  await expect(page.getByTestId('pen-lwsj8')).toHaveText('2');
  await page.screenshot({ path: info.outputPath('uv-live.png') });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByTestId('pen-w3xNHB').click();
  await expect(page.getByTestId('pen-lf8Em')).toHaveText('0.4');
  await page.screenshot({ path: info.outputPath('rain-live.png') });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByTestId('pen-ntJL4').click();
  await expect(page.getByTestId('pen-D900YJ')).toHaveText('Warnings unavailable');
  await page.screenshot({ path: info.outputPath('rain-commute-live.png') });
});
