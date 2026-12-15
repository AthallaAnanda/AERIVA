import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function capture(page: Page, name: string) {
  if (process.env.AERIVA_CAPTURE_PARITY === '1') {
    await page.screenshot({ path: test.info().outputPath(`${name}.png`), animations: 'disabled' });
  }
}

async function signIn(page: Page, savedPreferences = true) {
  const email = 'pivot@example.org';
  if (savedPreferences) await page.addInitScript(email => {
    window.localStorage.setItem('aeriva:profile:v1', JSON.stringify({ email, profiles: {
      [email]: { name: 'Pivot Tester', preferences: { city: 'Jakarta', area: 'Jakarta Pusat, Gambir', activity: 'Lari', sensitivity: [] }, sessions: [] },
    } }));
  }, email);
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'test-only', expires_in: 3600 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { id: 123, email, name: 'Pivot Tester' } }));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/events', route => route.fulfill({ json: { status: 'available', data: { items: [] } } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Log in to AERIVA' })).toBeVisible();
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

for (const width of [320, 390, 430]) {
  test(`pivot keeps the Record entry and independent tabs usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await signIn(page);
    const record = page.getByRole('button', { name: 'Prepare to record an activity', exact: true });
    await expect(record).toBeVisible();
    await page.getByRole('button', { name: 'Open air quality forecast' }).click();
    await expect(page.getByRole('heading', { name: 'Weather & air' })).toBeVisible();
    await expect(page.getByText('— US AQI', { exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Forecast / }).nth(5)).toBeInViewport({ ratio: 0.99 });
    await capture(page, `weather-unavailable-${width}`);
    await page.getByRole('button', { name: 'Go back' }).click();
    await record.click();
    await expect(page.getByRole('heading', { name: 'Prepare to record' })).toBeVisible();
    await expect(page.getByText('Opening this screen does not start recording.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start GPS recording' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Choose a sport' }).click();
    await page.getByRole('button', { name: 'Cycling', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Cycling', exact: true })).toBeChecked();
    await page.getByRole('button', { name: 'Go back' }).click();
    await page.getByRole('tab', { name: 'Explore' }).click();
    await page.getByRole('button', { name: 'Races & events' }).click();
    await expect(page.getByRole('heading', { name: 'Races & events' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Search events' })).toBeVisible();
    await capture(page, `localloop-empty-${width}`);
  });
}

test('creates, edits, and removes a plan even when forecast is unavailable', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Open air quality forecast' }).click();
  await page.getByRole('tab', { name: /^Forecast / }).nth(1).click();
  await page.getByRole('button', { name: 'Plan an activity' }).click();
  await expect(page.getByRole('heading', { name: 'Plan activity' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save plan', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Check another time' }).click();
  await expect(page.getByRole('heading', { name: 'Check another time' })).toBeVisible();
  const title = page.getByLabel('Plan title', { exact: true });
  await title.fill('Evening ride');
  await page.getByLabel('Start time (HH:mm)', { exact: true }).fill('23:45');
  await page.getByRole('button', { name: 'Compare start times' }).click();
  await expect(page.getByRole('heading', { name: 'Compare start times' })).toBeVisible();
  await page.getByLabel('Alternative start time (HH:mm)', { exact: true }).fill('20:00');
  await expect(page.getByText('Both different times need complete forecasts to compare.')).toBeVisible();
  await expect(page.getByText('23:45–00:15 (+1 day)')).toBeVisible();
  await capture(page, 'compare-without-forecast');
  await page.getByRole('button', { name: 'Use 20:00' }).click();
  await expect(page.getByLabel('Start time (HH:mm)', { exact: true })).toHaveValue('20:00');
  await page.getByLabel('Start time (HH:mm)', { exact: true }).fill('23:45');
  await page.getByRole('button', { name: 'Choose planned area' }).click();
  await page.getByRole('radio', { name: 'Bandung, Coblong' }).click();
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Evening ride' })).toBeVisible();
  await expect(page.getByText(/23:45.*Bandung, Coblong/)).toBeVisible();
  await page.getByRole('button', { name: 'Evening ride' }).click();
  await expect(page.getByRole('heading', { name: 'Evening ride' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit plan' }).click();
  await title.fill('Late ride');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Late ride' }).click();
  await page.getByRole('button', { name: 'Delete plan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Delete this plan?' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete plan', exact: true }).click();
  await expect(page.getByText('No saved plans yet.')).toBeVisible();
});

test('verified signup handles incorrect codes and sends only the server-issued ticket with account details', async ({ page }) => {
  const address = 'signup@example.org';
  const bodies: unknown[] = [];
  await page.route('**/api/v1/auth/registration-code', route => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { status: 'accepted' } });
  });
  await page.route('**/api/v1/auth/registration-code/verify', route => {
    const payload = route.request().postDataJSON();
    bodies.push(payload);
    return payload.code === '000042' ? route.fulfill({ json: { verification_token: 't'.repeat(43) } })
      : route.fulfill({ status: 400, json: {} });
  });
  await page.route('**/api/v1/auth/register-verified', route => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: {} });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await page.getByLabel('Email address', { exact: true }).fill(address);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await page.getByLabel('Verification code', { exact: true }).fill('123456');
  await page.getByRole('button', { name: 'Verify code', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Code is incorrect or expired.');
  await page.getByLabel('Verification code', { exact: true }).fill('000042');
  await page.getByRole('button', { name: 'Verify code', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Signup Tester');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose a password' })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('a-new-test-password');
  await page.getByLabel('Confirm password', { exact: true }).fill('a-new-test-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Log in to AERIVA' })).toBeVisible();
  await expect(page.getByText('Account created. Log in with the password you just created.')).toBeVisible();
  expect(bodies).toEqual([{ email: address }, { email: address, code: '123456' }, { email: address, code: '000042' },
    { email: address, name: 'Signup Tester', password: 'a-new-test-password', verification_token: 't'.repeat(43) }]);
});

test('cold start and first login use the prototype onboarding without reading a cold navigation ref', async ({ page }) => {
  const navigationErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes("navigation' object hasn't been initialized")) {
      navigationErrors.push(message.text());
    }
  });
  await signIn(page, false);
  await expect(page.getByRole('heading', { name: 'Where do you want to check conditions?' })).toBeVisible();
  await page.getByLabel('Search cities or districts').fill('coblong');
  await page.getByRole('radio', { name: 'Bandung, Coblong' }).click();
  await page.getByRole('button', { name: 'Use Bandung, Coblong' }).click();
  await page.getByRole('checkbox', { name: 'Air quality' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Cycling', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your activities are private by default' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue with these settings' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Pivot!' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Home' }).click();
  await expect(page.getByRole('button', { name: 'Prepare to record an activity' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search locations. Current area: Bandung, Coblong' })).toBeVisible();
  expect(navigationErrors).toEqual([]);
});

test('an older Core never advances signup to a fake OTP and still offers real login', async ({ page }) => {
  await page.route('**/api/v1/auth/registration-code', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/v1/auth/register', () => { throw new Error('Signup must not fall back to unverified registration.'); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await page.getByLabel('Email address').fill('qa@example.org');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Email verification is unavailable on this server.');
  await expect(page.getByLabel('Verification code', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Already have an account? Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Log in to AERIVA' })).toBeVisible();
});

test('password reset uses only a real-format link for this Core and shows expired and saved outcomes', async ({ page }) => {
  const expired = 'a'.repeat(43), fresh = 'b'.repeat(43);
  const received: unknown[] = [];
  await page.route('**/api/v1/auth/password-reset/confirm', route => {
    const body = route.request().postDataJSON();
    received.push(body);
    return route.fulfill(body.token === fresh ? { status: 204 } : { status: 400, json: {} });
  });
  await page.goto('/');
  const origin = new URL(page.url()).origin;
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Forgot password' }).click();
  const enter = async (link: string) => {
    await page.getByRole('button', { name: 'I already have a reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await page.getByLabel('Reset link', { exact: true }).fill(link);
    await page.getByLabel('New password', { exact: true }).fill('test-reset-password');
    await page.getByLabel('Confirm new password', { exact: true }).fill('test-reset-password');
    await page.getByRole('button', { name: 'Update password' }).click();
  };
  await enter(`https://wrong.example/api/v1/auth/reset#${expired}`);
  await expect(page.getByRole('alert')).toContainText('Paste the full AERIVA reset link');
  expect(received).toEqual([]);
  await page.getByLabel('Reset link', { exact: true }).fill(`${origin}/api/v1/auth/reset#${expired}`);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('heading', { name: 'Reset link expired' })).toBeVisible();
  await page.getByRole('button', { name: 'Request a new reset link' }).click();
  await enter(`${origin}/api/v1/auth/reset#${fresh}`);
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to log in' }).click();
  await expect(page.getByRole('heading', { name: 'Log in to AERIVA' })).toBeVisible();
  expect(received).toEqual([expired, fresh].map(token => ({ token, password: 'test-reset-password' })));
});

test('filters published events and keeps saved LocalLoop targets separate from activity plans', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T00:00:00Z'));
  await signIn(page);
  const race = { id: 7, title: 'Bandung Race', status: 'published', category: 'Running', event_format: 'in_person',
    starts_at: '2026-12-11T01:00:00Z', ends_at: '2026-12-11T02:00:00Z', location: 'Bandung' };
  const clinic = { ...race, id: 8, title: 'Bike Clinic', category: 'Cycling' };
  await page.route('**/api/events', route => route.fulfill({ json: { status: 'available', data: { items: [race, clinic] } } }));
  await page.route('**/api/events/7', route => route.fulfill({ json: { status: 'available', data: race } }));
  await page.getByRole('tab', { name: 'Explore' }).click();
  await page.getByRole('button', { name: 'Races & events' }).click();
  await expect(page.getByText('Bike Clinic', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Running', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Running', exact: true })).toBeChecked();
  await expect(page.getByText('Bike Clinic', { exact: true })).toHaveCount(0);
  await capture(page, 'localloop-filtered');
  await page.getByRole('textbox', { name: 'Search events' }).fill('unknown');
  await expect(page.getByText('No matches. Change the search or category.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Search events' }).fill('bandung');
  await page.getByRole('button', { name: 'Lihat acara Bandung Race' }).click();
  await expect(page.getByRole('button', { name: 'Buat rencana kunjungan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Simpan ke kalender latihan' }).click();
  await expect(page.getByRole('button', { name: 'Hapus dari kalender latihan' })).toBeVisible();
  await page.getByRole('button', { name: 'Kembali ke acara LocalLoop' }).click();
  await page.getByRole('button', { name: 'Kembali ke Explore' }).click();
  await page.getByRole('tab', { name: 'Activity' }).click();
  await page.getByRole('button', { name: 'Training calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Training calendar' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Calendar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Bandung Race' })).toBeVisible();
  await capture(page, 'calendar-with-event');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('button', { name: 'Bandung Race' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('button', { name: 'Bandung Race' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prepare to record plan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove event from calendar' }).click();
  await expect(page.getByRole('button', { name: 'Bandung Race' })).toHaveCount(0);
});

test('CourtSlot marks old availability as unconfirmed but assesses the exact selected place and time', async ({ page }) => {
  const now = '2026-12-10T00:00:00Z';
  await page.clock.setFixedTime(new Date(now));
  await signIn(page);
  const start = '2026-12-10T01:00:00Z', end = '2026-12-10T02:00:00Z';
  const park = { id: 'park', name: 'Test park', type: 'park', address: 'Bandung', status: 'open', location: { lat: -6.91, lon: 107.61 } };
  const library = { ...park, id: 'library', name: 'Test library', type: 'library' };
  await page.route('**/api/facilities?*', route => route.fulfill({ json: { status: 'available', data: { items: [park, library] } } }));
  await page.route('**/api/facilities/park', route => route.fulfill({ json: { status: 'available', data: park } }));
  let requests = 0;
  await page.route('**/api/facilities/park/availability?*', route => route.fulfill({ json: { status: 'available', data: {
    facility_id: 'park', updated_at: ++requests === 1 ? '2026-12-09T23:45:00Z' : now,
    slots: [{ start, end, unit_id: 'unit-1', status: 'available', remaining_capacity: 3 }],
  } } }));
  await page.route('**/api/v1/environment/assessment?*', route => {
    expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual({ lat: '-6.91', lon: '107.61', start, end });
    return route.fulfill({ json: { generated_at: now, data_status: 'partial', periods: [{ start, end,
      indicators: [{ type: 'us_aqi', status: 'available', value: 42 }] }] } });
  });
  await page.getByRole('tab', { name: 'Explore' }).click();
  await page.getByRole('button', { name: 'Public facilities', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Public facilities' })).toBeVisible();
  await page.getByRole('radio', { name: 'Taman' }).click();
  await expect(page.getByRole('button', { name: 'Test library' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Search facilities' }).fill('unknown');
  await expect(page.getByText('No matches. Change the search or category.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Search facilities' }).fill('park');
  await capture(page, 'courtslot-filtered');
  await page.getByRole('button', { name: 'Test park' }).click();
  await expect(page.getByText('Status belum terkonfirmasi', { exact: true })).toBeVisible();
  await expect(page.getByText('Sisa kapasitas: 3')).toHaveCount(0);
  await page.getByRole('button', { name: /^Cek prakiraan untuk waktu ini/ }).click();
  await expect(page.getByText('Kualitas udara (US AQI): 42')).toBeVisible();
  await capture(page, 'courtslot-stale-slot');
  await page.getByRole('button', { name: 'Muat ulang slot' }).click();
  await expect(page.getByText('Sisa kapasitas: 3')).toBeVisible();
});

test('Weather scopes hourly readings and warnings to the selected WIB day and leaves out-of-horizon days empty', async ({ page }) => {
  const issued = '2026-12-10T15:00:00Z';
  await page.clock.setFixedTime(new Date(issued));
  await signIn(page);
  await page.route('**/api/v1/environment/planning-data?*', route => {
    const start = new URL(route.request().url()).searchParams.get('start');
    const period = (at: string, aqi: number) => ({
      start: at, indicators: [{ type: 'us_aqi', value: aqi, status: 'available' }], levels: { air: 1 },
    });
    return route.fulfill({ json: {
      generated_at: issued, warning_status: 'available',
      warnings: [{ headline: 'Test advisory', effective: '2026-12-10T17:00:00Z', expires: '2026-12-10T19:00:00Z' }],
      periods: start === '2026-12-10T17:00:00.000Z' ? [period('2026-12-10T17:00:00Z', 61)]
        : [period('2026-12-10T16:00:00Z', 32), period('2026-12-10T17:00:00Z', 61)],
    } });
  });
  const calls: string[] = [];
  page.on('request', req => { if (req.url().includes('/planning-data?')) calls.push(req.url()); });
  await page.getByRole('button', { name: 'Open air quality forecast' }).click();
  const air = page.getByRole('tab', { name: 'Show hourly air quality' });
  await expect(air).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: '23:00 WIB, 32 US AQI' })).toBeVisible();
  await expect(page.getByText('Test advisory')).toHaveCount(0);
  await page.getByRole('tab', { name: /^Forecast / }).nth(1).click();
  await expect(page.getByRole('button', { name: '00:00 WIB, 61 US AQI' })).toBeVisible();
  await page.getByRole('tab', { name: 'Show hourly uv index' }).click();
  await expect(page.getByRole('button', { name: '00:00 WIB, unavailable' })).toBeVisible();
  await air.click();
  await expect(page.getByText('Test advisory')).toBeVisible();
  const knownCalls = calls.length;
  await page.getByRole('tab', { name: /^Forecast / }).nth(6).click();
  await expect(page.getByText('Forecast is not available for this date.')).toBeVisible();
  await expect(page.getByText('— US AQI', { exact: true })).toBeVisible();
  expect(calls).toHaveLength(knownCalls);
});

test('only complete forecast windows get a score and can appear as suggested plan times', async ({ page }) => {
  const issued = '2026-12-10T00:00:00Z';
  await page.clock.setFixedTime(new Date(issued));
  await signIn(page);
  const indicators = [{ type: 'us_aqi', value: 35, status: 'available' }];
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: issued, warning_status: 'available', periods: [
      { start: '2026-12-10T01:00:00Z', indicators, levels: { air: 0, heat: 0, uv: 0, rain: 0 } },
      { start: '2026-12-10T02:00:00Z', indicators, levels: { air: 0, heat: 0, uv: 0 } },
    ],
  } }));
  await page.getByRole('button', { name: 'Open air quality forecast' }).click();
  await expect(page.getByText('100', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'How this score is calculated' }).click();
  await expect(page.getByText('Level 0 · Weight 3').first()).toBeVisible();
  await page.getByRole('button', { name: '09:00 WIB, 35 US AQI' }).click();
  await expect(page.getByText(/^ACTIVITY SCORE/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Plan an activity' }).click();
  const suggestion = page.getByRole('radio', { name: '08:00–08:30' });
  await expect(suggestion).toBeVisible();
  await expect(page.getByRole('radio', { name: '09:00–09:30' })).toHaveCount(0);
  await suggestion.click();
  await page.getByRole('button', { name: 'Check another time' }).click();
  await expect(page.getByLabel('Start time (HH:mm)')).toHaveValue('08:00');
});

for (const width of [320, 390, 430]) {
  test(`Plan activity opens the prototype planner and saves the chosen forecast slot at ${width}px`, async ({ page }) => {
    const now = '2026-12-10T00:00:00Z';
    await page.clock.setFixedTime(new Date(now));
    await page.setViewportSize({ width, height: 844 });
    await signIn(page);
    await page.route('**/api/v1/environment/planning-data?*', route => {
      const first = Date.parse(new URL(route.request().url()).searchParams.get('start')!);
      return route.fulfill({ json: {
        generated_at: now, warning_status: 'available',
        periods: Array.from({ length: 6 }, (_, hour) => ({
          start: new Date(first + 3_600_000 * hour).toISOString(),
          levels: { air: 0, heat: 0, uv: 0, rain: 0 },
          indicators: [{ type: 'us_aqi', status: 'available', value: 30 }],
        })),
      } });
    });
    await page.getByRole('button', { name: 'Open Plans' }).click();
    await expect(page.getByRole('heading', { name: 'Plan activity' })).toBeVisible();
    const days = page.getByRole('tablist', { name: 'Choose plan day' }).getByRole('tab');
    await expect(days).toHaveCount(7);
    await expect(days.nth(5)).toBeInViewport({ ratio: 0.98 });
    await expect(page.getByRole('textbox', { name: 'Plan title' })).toHaveCount(0);
    const slots = page.getByRole('radiogroup', { name: 'Suggested start times' }).getByRole('radio');
    await expect(slots).toHaveCount(3);
    await expect(slots.first()).toBeChecked();
    await expect(slots.nth(1)).toHaveAccessibleName('10:00–10:30');
    await expect(slots.nth(2)).toHaveAccessibleName('12:00–12:30');
    await expect(page.getByRole('button', { name: 'Save plan', exact: true })).toBeInViewport();
    await capture(page, `planner-${width}`);
    await page.getByRole('radio', { name: '45 minutes' }).click();
    await expect(slots.nth(1)).toHaveAccessibleName('10:00–10:45');
    await slots.nth(1).click();
    await expect(slots.nth(1)).toBeChecked();
    await page.getByRole('button', { name: 'View score details (10:00)' }).click();
    await expect(page.getByText('30 US AQI · —°C · UV — · Rain —% at start')).toBeVisible();
    await page.getByRole('button', { name: 'Save plan', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Saved plans' })).toBeVisible();
    await expect(page.getByText(/10:00–10:45 WIB/)).toBeVisible();
    await page.getByRole('button', { name: 'Go back' }).click();
    await page.getByRole('button', { name: 'Saved plans, 1' }).click();
    await expect(page.getByRole('heading', { name: 'Saved plans' })).toBeVisible();
  });
}

test('the online basemap is opt-in and tile failure leaves Record and private routes available', async ({ page }) => {
  let tiles = 0;
  await page.route('https://aeriva-tests.invalid/**', route => { tiles++; return route.abort(); });
  await signIn(page);
  await expect(page.getByRole('button', { name: /^Zoom (in|out)$/ })).toHaveCount(0);
  await page.getByLabel('Area map', { exact: true }).press('+');
  expect(tiles).toBe(0);
  await page.getByRole('button', { name: 'Load online map', exact: true }).click();
  await expect(page.getByText('Basemap could not be loaded')).toBeVisible();
  expect(tiles).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Prepare to record an activity' }).click();
  await expect(page.getByRole('heading', { name: 'Prepare to record' })).toBeVisible();
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('tab', { name: 'Explore' }).click();
  await page.getByRole('button', { name: 'Routes & navigation' }).click();
  await expect(page.getByText('Private routes require the AERIVA native build and a verified device account.')).toBeVisible();
});

test('using current GPS location on Home loads the basemap automatically', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -6.1754, longitude: 106.8272 });
  let requests = 0;
  await page.route('https://aeriva-tests.invalid/**', route => {
    requests++;
    return route.fulfill({ contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2sAAAAASUVORK5CYII=', 'base64') });
  });
  await signIn(page);
  expect(requests).toBe(0);
  await page.getByRole('button', { name: 'Use current location for forecast' }).click();
  await expect(page.getByRole('button', { name: 'Search locations. Current area: Current location' })).toBeVisible();
  await expect.poll(() => requests).toBeGreaterThan(0);
  await expect(page.getByText('Basemap unavailable', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Basemap could not be loaded', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hide online map', exact: true })).toBeVisible();
  const pin = page.getByTestId('user-location-marker');
  const heading = pin.getByTestId('user-heading');
  await expect(pin).toBeVisible();
  await expect(heading).toHaveCount(0);
  await page.evaluate(() => {
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { absolute: true, alpha: 270 }));
  });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveAttribute('transform', 'rotate(90)');
});

test('map zoom works through keyboard, wheel and pinch without visible buttons or private tile requests', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let tiles = 0;
  await page.route('https://aeriva-tests.invalid/**', route => { tiles++; return route.abort(); });
  await signIn(page);
  const map = page.getByLabel('Area map', { exact: true });
  await expect(page.getByRole('button', { name: /^Zoom (in|out)$/ })).toHaveCount(0);
  const pin = map.locator('svg circle');
  await expect(pin).toBeVisible();
  const box = (await map.boundingBox())!;
  const readX = async () => Number(await pin.getAttribute('cx'));
  const start = await readX();
  await page.mouse.move(box.x + box.width / 2 - 35, box.y + box.height / 2 - 45);
  await page.mouse.wheel(0, -100);
  await expect.poll(readX).toBeGreaterThan(start + 25);
  const beforePinch = await readX();

  const cdp = await page.context().newCDPSession(page);
  const focalX = box.x + box.width / 2 - 50, y = box.y + box.height / 2 - 45;
  const touches = (radius: number) => [{ x: focalX - radius, y, id: 1 }, { x: focalX + radius, y, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches(85) });
  for (const radius of [70, 55, 40, 25]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches(radius) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(readX).toBeLessThan(beforePinch - 25);
  const afterPinch = await readX();
  await map.press('+');
  await expect.poll(readX).not.toBe(afterPinch);
  expect(tiles).toBe(0);
});

test('Activity exposes native import and training without showing sample workouts on web', async ({ page }) => {
  await signIn(page);
  await page.getByRole('tab', { name: 'Activity' }).click();
  await expect(page.getByText('Cumulative distance')).toBeVisible();
  await expect(page.getByText('No goal set')).toBeVisible();
  await expect(page.getByText('No activities yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record activity' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log manually' })).toBeVisible();
  await page.getByRole('button', { name: 'Devices & imports' }).click();
  await page.getByRole('button', { name: 'Import activity file' }).click();
  await expect(page.getByText('Import requires the AERIVA Android or iOS development build and a verified device account.')).toBeVisible();
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('button', { name: 'Training & performance' }).click();
  await expect(page.getByText('No qualifying split')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prepare interval workout' })).toBeDisabled();
});

test('the mapped Home area and Profile privacy settings stay in the new UI', async ({ page }) => {
  await page.route('https://photon.komoot.io/api/**', route => route.abort());
  await signIn(page);
  await page.getByRole('button', { name: /^Search locations\. Current area:/ }).click();
  await page.getByLabel('Search cities or districts').fill('Gelora Bung Karno');
  await page.getByRole('button', { name: 'Gelora Bung Karno, Jakarta Pusat' }).click();
  await expect(page.getByRole('button', { name: 'Search locations. Current area: Gelora Bung Karno, Jakarta Pusat' })).toBeVisible();
  await page.getByRole('tab', { name: 'Profile', exact: true }).click();
  await expect(page.getByRole('button', { name: 'View activity history' })).toContainText('0.0 km');
  await page.getByRole('button', { name: 'Privacy & data', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Privacy & data', exact: true })).toBeVisible();
  await expect(page.getByLabel('Display name')).toHaveValue('Pivot Tester');
});

test('Home searches incomplete place names on the map and forecasts the selected result', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.route('https://photon.komoot.io/api/**', route => {
    const url = new URL(route.request().url());
    expect([...url.searchParams.keys()].sort()).toEqual(['countrycode', 'limit', 'q']);
    expect(route.request().headers()).not.toHaveProperty('authorization');
    return route.fulfill({ json: { features: [
      { geometry: { type: 'Point', coordinates: [107.7346278, -6.4983887] }, properties: { name: 'Subang', state: 'West Java', country: 'Indonesia', countrycode: 'ID' } },
      { geometry: { type: 'Point', coordinates: [181, 0] }, properties: { name: 'Invalid point', countrycode: 'ID' } },
    ] } });
  });
  await signIn(page);
  await page.getByRole('button', { name: /^Search locations\. Current area:/ }).click();
  const search = page.getByRole('textbox', { name: 'Search cities or districts' });
  await expect(search).toBeFocused();
  await search.fill('sub');
  await expect(page.getByRole('button', { name: 'Surabaya, Gubeng', exact: true })).toBeVisible();
  const remote = page.getByRole('button', { name: 'Subang, West Java, Indonesia', exact: true });
  await expect(remote).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invalid point' })).toHaveCount(0);
  await capture(page, 'home-place-search');
  const updated = page.waitForRequest(request => {
    const { pathname, searchParams } = new URL(request.url());
    return pathname.endsWith('/planning-data') && searchParams.get('lat') === '-6.4983887' && searchParams.get('lon') === '107.7346278';
  });
  await remote.click();
  await updated;
  await expect(search).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Search locations. Current area: Subang, West Java, Indonesia' })).toBeVisible();
});

test('prototype entry points show intentional unavailable states without enabling sharing or sync', async ({ page }) => {
  await signIn(page);
  await page.getByRole('tab', { name: 'Explore', exact: true }).click();
  await page.getByRole('button', { name: 'Segments & challenges' }).click();
  await expect(page.getByRole('heading', { name: 'Segments & challenges' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join challenge' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('tab', { name: 'Profile', exact: true }).click();
  await page.getByRole('button', { name: 'Live location', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Live location', exact: true })).toBeVisible();
  await expect(page.getByText(/Your device does not send a location/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Start sharing/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('button', { name: 'Web companion', exact: true }).click();
  await expect(page.getByText(/No synced activities are available/)).toBeVisible();
});

test('community requires explicit enrollment and follower approval before any sharing', async ({ page }) => {
  const own = '00000000-0000-4000-8000-000000000001', other = '00000000-0000-4000-8000-000000000002';
  let joined = false, followed = false;
  await page.route('**/api/v1/community/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    expect(request.headers().authorization).toBe('Bearer test-only');
    if (request.method() === 'PUT' && path.endsWith('/me')) {
      expect(request.postDataJSON()).toEqual({ alias: 'Running friend', consent: 'approved-followers-v1' });
      joined = true;
    }
    if (request.method() === 'PUT' && path.endsWith(`/following/${other}`)) {
      expect(request.postData()).toBeNull();
      followed = true;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/me')) return route.fulfill({ json: {
      profile: joined ? { id: own, alias: 'Running friend' } : null, incoming: [],
      following: followed ? [{ id: other, alias: 'Test recipient', approved: false }] : [], muted: [], blocked: [],
    } });
    return route.fulfill({ json: [] });
  });
  await signIn(page);
  await page.getByRole('tab', { name: 'Explore' }).click();
  await page.getByRole('button', { name: 'Community', exact: true }).click();
  await page.getByRole('textbox', { name: 'Community alias' }).fill('Running friend');
  expect(joined).toBe(false);
  await page.getByRole('button', { name: 'Review community access' }).click();
  await page.getByRole('button', { name: 'Join with approved followers only' }).click();
  await expect(page.getByText(`Invite code: ${own}`)).toBeVisible();
  await expect(page.getByText('No visible cards yet.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Follower invite code' }).fill(other);
  await page.getByRole('button', { name: 'Request to follow' }).click();
  await expect(page.getByText('Test recipient · Awaiting approval')).toBeVisible();
  await expect(page.getByText('No visible cards yet.')).toBeVisible();
});
