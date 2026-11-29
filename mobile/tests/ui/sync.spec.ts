import { test, expect } from '@playwright/test';

test('migrates local account and saves a new plan to its server data', async ({ page, context }) => {
  const email = 'sync@example.org';
  const profile = {
    name: 'Test', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [], activeStart: '', activeEnd: '', departStart: '', departEnd: '', returnStart: '', returnEnd: '' },
    sessions: [], plans: [], exposure: false, adapt: false, hidePattern: false, notifications: [], briefAt: '07:00', quietStart: '22:00', quietEnd: '06:00',
    widgetCity: true, widgetActivity: null, hiddenGear: [], checkedGear: { day: '', ids: [] }, timer: null,
  };
  await context.addInitScript(({ email, profile }) => localStorage.setItem('aeriva:profile:v1', JSON.stringify({ email, profiles: { [email]: profile } })), { email, profile });
  let revision = 0;
  let saved: any = null;
  await context.route('https://apayapapaya.stei.site/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { access_token: 'test-token', token_type: 'bearer', expires_in: 3600 } });
    if (path.endsWith('/user-data') && request.method() === 'GET') return route.fulfill({ json: { revision, data: saved } });
    if (path.endsWith('/user-data') && request.method() === 'PUT') {
      const payload = request.postDataJSON();
      if (payload.revision !== revision) return route.fulfill({ status: 409, json: {} });
      saved = payload.data; revision++;
      return route.fulfill({ json: { revision } });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('example-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Plan activity', exact: true })).toBeVisible();
  await expect.poll(() => revision).toBeGreaterThan(0);
  await page.getByTestId('pen-sq6ow').click();
  await page.getByRole('button', { name: 'Plan activity', exact: true }).click();
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await expect.poll(() => saved?.plans?.length).toBe(1);
  const actual = await page.evaluate((at: number) => new Date(at).toDateString(), saved.plans[0].start);
  const tomorrow = await page.evaluate(() => { const date = new Date(); date.setDate(date.getDate() + 1); return date.toDateString(); });
  expect(actual).toBe(tomorrow);
});

test('keeps unsynchronised device data when a different server profile exists', async ({ page, context }) => {
  const email = 'conflict@example.org';
  const local = { name: 'Device', sessions: [{ id: 'local-session' }], plans: [] };
  await context.addInitScript(({ email, local }) => localStorage.setItem('aeriva:profile:v1', JSON.stringify({ email, profiles: { [email]: local } })), { email, local });
  let puts = 0;
  await context.route('https://apayapapaya.stei.site/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path.endsWith('/auth/login')) return route.fulfill({ json: { access_token: 'test-token', token_type: 'bearer', expires_in: 3600 } });
    if (path.endsWith('/user-data') && request.method() === 'GET') return route.fulfill({ json: { revision: 1, data: { name: 'Server', sessions: [], plans: [] } } });
    if (request.method() === 'PUT') puts++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('example-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByText(/Ada data berbeda di perangkat dan server/)).toBeVisible();
  expect(puts).toBe(0);
  expect(await page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email].sessions[0].id, email)).toBe('local-session');
});
