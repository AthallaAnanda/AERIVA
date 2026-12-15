import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function signInFixture(page: Page, email: string, profile: Record<string, unknown> = {}) {
  await page.addInitScript(({ email, profile }) => {
    if (localStorage.getItem('aeriva:profile:v1')) return;
    localStorage.setItem('aeriva:profile:v1', JSON.stringify({
      email, profiles: { [email]: { name: 'Tester', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [] }, sessions: [], ...profile } },
    }));
  }, { email, profile });
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'test-session', expires_in: 14400 } }));
  await page.route('**/api/v1/auth/me', async route => {
    if (route.request().method() === 'PATCH') {
      return route.fulfill({ json: { name: route.request().postDataJSON().name, email } });
    }
    return route.fulfill({ json: { name: 'Tester', email } });
  });
}

async function logIn(page: Page, email: string) {
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

test('opens LocalLoop outlook and checks only the CourtSlot range chosen for a visit', async ({ page }) => {
  const email = 'visitor@example.org';
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date('2026-12-09T00:00:00Z'));
  await signInFixture(page, email);
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: { periods: [] } }));
  const event = { id: 7, title: 'Community Sports Day', status: 'published', event_format: 'in_person',
    starts_at: '2026-12-09T02:00:00Z', ends_at: '2026-12-09T03:00:00Z', location: 'Bandung',
    latitude: null, longitude: null, description: 'Kegiatan olahraga publik.' };
  const online = { ...event, id: 8, title: 'Online talk', event_format: 'online' };
  const facility = { id: 'park-a', name: 'Taman Uji', address: 'Bandung', type: 'park', status: 'open', location: { lat: -6.91, lon: 107.61 } };
  const start = '2026-12-09T04:00:00Z', end = '2026-12-09T05:00:00Z';
  const slot = { start, end, unit_id: 'unit-a', status: 'available', remaining_capacity: 1 };
  const assessment = (start: string, end: string, value: number) => ({
    generated_at: '2026-12-09T00:00:00Z', data_status: 'partial', periods: [{
      start, end, assessment_status: 'insufficient_data',
      indicators: [{ type: 'us_aqi', value, status: 'available', unit: 'index' }],
    }],
  });
  let catalogueCalls = 0, outlookCalls = 0, previewCalls = 0;
  await page.route(/\/api\/(events|event-outlook|facilities|visit-preview)(\/|\?|$)/, async route => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const available = (data: unknown) => ({ status: 'available', data });
    expect(request.headers().authorization).toBe('Bearer test-session');
    expect(request.headers()['x-api-key']).toBeUndefined();
    expect(request.method()).toBe('GET');
    if (pathname === '/api/events') {
      ++catalogueCalls;
      return route.fulfill({ json: catalogueCalls === 1 ? { status: 'unavailable', http_status: 401 }
        : available({ items: catalogueCalls === 2 ? [] : [event, online] }) });
    }
    if (pathname === '/api/events/7' || pathname === '/api/events/8') {
      return route.fulfill({ json: available(pathname.endsWith('/7') ? event : online) });
    }
    if (pathname === '/api/event-outlook') {
      outlookCalls++;
      expect(Object.fromEntries(searchParams)).toEqual({ event_id: '7', lat: '-6.885', lon: '107.6131' });
      return route.fulfill({ json: {
        event: available(event),
        environment: outlookCalls === 1 ? { status: 'unavailable', http_status: 422 }
          : available(assessment(event.starts_at, event.ends_at, 42)),
      } });
    }
    if (pathname === '/api/facilities') return route.fulfill({ json: available({ items: [facility], next_cursor: null }) });
    if (pathname === '/api/facilities/park-a') return route.fulfill({ json: available(facility) });
    if (pathname === '/api/facilities/park-a/availability') {
      return route.fulfill({ json: available({ facility_id: facility.id, updated_at: start, slots: [
        { ...slot, start: event.starts_at, end: event.ends_at, unit_id: 'unit-b', status: 'full' }, slot,
      ] }) });
    }
    expect(pathname).toBe('/api/visit-preview');
    expect(Object.fromEntries(searchParams)).toEqual({ event_id: '7', facility_id: facility.id, start, end });
    return route.fulfill({ json: {
      event: available(event), facility: available(facility),
      availability: ++previewCalls === 1 ? { status: 'unavailable', http_status: 429 }
        : available({ facility_id: facility.id, updated_at: start, slots: [slot] }),
      environment: available(assessment(start, end, 58)), is_reservation_confirmation: false,
    } });
  });

  await logIn(page, email);
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await page.getByRole('button', { name: 'Jelajahi acara LocalLoop' }).click();
  await expect(page.getByText('LocalLoop belum bisa diakses saat ini.')).toBeVisible();
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByText('Belum ada acara publik di LocalLoop.')).toBeVisible();
  await page.getByRole('button', { name: 'Muat ulang acara' }).click();
  await page.getByRole('button', { name: 'Lihat acara Online talk' }).click();
  await expect(page.getByText(/tidak berlaku untuk acara online/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lihat outlook lingkungan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Kembali ke acara LocalLoop' }).click();
  await page.getByRole('button', { name: 'Lihat acara Community Sports Day' }).click();
  await page.getByRole('button', { name: 'Lihat outlook lingkungan' }).click();
  await expect(page.getByText(/belum menyediakan koordinat acara/)).toBeVisible();
  expect(outlookCalls).toBe(0);
  await page.getByRole('button', { name: 'Pilih distrik outlook' }).click();
  await page.getByRole('dialog', { name: 'Pilih distrik outlook' }).getByRole('button', { name: 'Bandung, Coblong' }).click();
  await expect(page.getByText('Waktu acara berada di luar cakupan prakiraan AERIVA.')).toBeAttached();
  await expect(page.getByRole('heading', { name: event.title })).toBeVisible();
  await page.getByRole('button', { name: 'Muat ulang outlook acara' }).click();
  await expect(page.getByText('Kualitas udara (US AQI): 42')).toBeAttached();
  await expect(page.getByText('Tingkat kewaspadaan belum tersedia', { exact: false })).toBeAttached();
  await page.getByRole('button', { name: 'Buat rencana kunjungan' }).click();
  await page.getByRole('button', { name: 'Taman Uji', exact: true }).click();
  await expect(page.getByText('Penuh', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pilih slot kunjungan/ })).toHaveCount(1);
  expect(previewCalls).toBe(0);
  await page.getByRole('button', { name: /^Pilih slot kunjungan/ }).click();
  await expect(page.getByRole('heading', { name: 'Rencana kunjungan' })).toBeVisible();
  await expect(page.getByText('Ketersediaan slot belum bisa diperiksa.')).toBeAttached();
  await expect(page.getByText('Kualitas udara (US AQI): 58')).toBeAttached();
  await page.getByRole('button', { name: 'Perbarui rencana kunjungan' }).click();
  await expect(page.getByText('Slot terpilih tersedia. Bukan konfirmasi reservasi.')).toBeAttached();
  expect(previewCalls).toBe(2);
});

test('live planning, session logging and check-in use the selected record instead of the sample', async ({ page }) => {
  const email = 'planner@example.org';
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date('2026-12-08T07:00:00Z'));
  await page.addInitScript(email => {
    if (localStorage.getItem('aeriva:profile:v1')) return;
    localStorage.setItem('aeriva:profile:v1', JSON.stringify({
      email, profiles: { [email]: { name: 'Planner', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [] }, sessions: [] } },
    }));
  }, email);
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'planner-session', expires_in: 14400 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { name: 'Planner', email } }));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: '2026-12-08T07:00:00Z', warning_status: 'available',
    periods: [{
      start: '2026-12-08T08:00:00Z', levels: { air: 0, heat: 0, uv: 0, rain: 0 }, indicators: [],
    }],
  } }));
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Plan activity', exact: true }).click();
  await page.getByRole('button', { name: 'Activity Running', exact: true }).click();
  await page.getByTestId('pen-gXGhl').click();
  await expect(page.getByRole('button', { name: 'Activity Cycling', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change area', exact: true }).click();
  await page.getByLabel('Search a city or district').fill('Bandung');
  await page.getByRole('button', { name: 'Bandung, Coblong', exact: true }).click();
  await page.getByRole('button', { name: 'Use this area', exact: true }).click();
  await expect(page.getByText('Bandung, Coblong', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose 15:00–15:30', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Check another time', exact: true }).click();
  await page.getByLabel('Hour', { exact: true }).fill('15');
  await page.getByLabel('Minute', { exact: true }).fill('30');
  await page.getByRole('button', { name: 'Use this time', exact: true }).click();
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await page.getByRole('button', { name: 'Open Cycling plan at 15:30', exact: true }).click();
  await page.clock.setFixedTime(new Date('2026-12-08T10:00:00Z'));
  await page.getByRole('button', { name: 'Log session', exact: true }).click();
  await expect(page.getByLabel('Actual start', { exact: true })).toHaveValue('15:30');
  await page.getByRole('button', { name: 'Save session', exact: true }).click();
  await page.getByRole('button', { name: 'Open Cycling session at 15:30', exact: true }).click();
  await expect(page.getByText('Conditions unavailable for this time and area.')).toBeVisible();
  await page.getByRole('button', { name: 'Add check-in', exact: true }).click();
  await page.getByTestId('pen-dc0ih').click();
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit check-in', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(email => {
    const { plans, sessions } = JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email];
    return { planLinked: sessions[0]?.planId === plans[0]?.id, area: sessions[0]?.area, rating: sessions[0]?.checkIn?.rating, levels: sessions[0]?.checkIn?.levels };
  }, email)).toEqual({ planLinked: true, area: 'Bandung, Coblong', rating: 'Nyaman', levels: {} });
  await page.getByRole('button', { name: 'Activities', exact: true }).click();
  await page.getByRole('button', { name: 'Logged', exact: true }).click();
  await page.getByRole('button', { name: 'Activity insights', exact: true }).click();
  await expect(page.getByText('Cycling summary')).toBeVisible();
  await expect(page.getByText('1 of 1 sessions have a check-in')).toBeVisible();
  await page.getByRole('button', { name: 'View sessions', exact: true }).click();
  await page.getByRole('button', { name: 'Open Cycling session at 15:30', exact: true }).click();
  await page.getByRole('button', { name: 'Edit check-in', exact: true }).click();
  await page.getByRole('button', { name: /Uncomfortable/ }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('[data-testid="pen-THubk"]:visible')).toHaveText('Uncomfortable');
  await page.getByRole('button', { name: 'Delete check-in', exact: true }).click();
  await page.getByTestId('pen-V000nc').click();
  await expect(page.getByRole('button', { name: 'Add check-in', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Activities', exact: true }).click();
  await page.getByRole('button', { name: 'Logged', exact: true }).click();
  await page.getByRole('button', { name: 'Choose logged date', exact: true }).click();
  await page.getByRole('button', { name: 'Mon, 7 Dec 2026', exact: true }).click();
  await expect(page.getByText('No sessions logged for this date.')).toBeVisible();
});

test('Choose date shows all six weeks on a short screen and returns to the correct flow', async ({ page }, info) => {
  const email = 'calendar@example.org';
  await page.setViewportSize({ width: 320, height: 400 });
  await page.clock.setFixedTime(new Date('2026-12-08T07:00:00Z'));
  await signInFixture(page, email);
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: { periods: [] } }));
  await logIn(page, email);
  await page.getByRole('button', { name: 'Activities', exact: true }).click();
  await page.getByRole('button', { name: 'Logged', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Choose logged date', exact: true });
  await trigger.click();
  const calendar = page.getByRole('dialog', { name: 'Choose date', exact: true });
  await calendar.getByRole('button', { name: 'Previous month' }).click();
  await expect(calendar.getByText('November 2026', { exact: true })).toBeVisible();
  await expect(calendar.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(calendar.getByRole('button', { name: 'Sun, 1 Nov 2026', exact: true })).toBeInViewport({ ratio: 1 });
  const lastDay = calendar.getByRole('button', { name: 'Mon, 30 Nov 2026', exact: true });
  await expect(lastDay).toBeInViewport({ ratio: 1 });
  await calendar.screenshot({ path: info.outputPath('choose-date-six-weeks.png') });
  await lastDay.click();
  await expect(trigger).toContainText('Mon, 30 Nov 2026');
  await trigger.click();
  await expect(calendar.getByRole('button', { name: 'Mon, 30 Nov 2026' })).toHaveAttribute('aria-pressed', 'true');
  await calendar.getByRole('button', { name: 'Next month' }).click();
  await expect(calendar.getByRole('button', { name: 'Wed, 9 Dec 2026' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(trigger).toContainText('Mon, 30 Nov 2026');
  await page.setViewportSize({ width: 320, height: 300 });
  await trigger.click();
  await lastDay.scrollIntoViewIfNeeded();
  await expect(lastDay).toBeInViewport({ ratio: 1 });
  await expect(calendar.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 });
  await calendar.getByRole('button', { name: 'Close', exact: true }).click();

  await page.setViewportSize({ width: 320, height: 400 });
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  const date = page.getByRole('button', { name: 'Session date', exact: true });
  await date.click();
  await calendar.getByRole('button', { name: 'Previous month' }).click();
  await calendar.getByRole('button', { name: 'Mon, 30 Nov 2026' }).click();
  await expect(date).toContainText('Mon, 30 Nov 2026');
  await page.getByRole('button', { name: 'Change area', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search a city or district' }).fill('Bandung');
  await page.getByRole('button', { name: 'Bandung, Coblong', exact: true }).click();
  await page.getByRole('button', { name: 'Use this area', exact: true }).click();
  await expect(page.getByText('Bandung, Coblong', { exact: true })).toBeAttached();
  await page.getByRole('button', { name: 'Save session', exact: true }).click();
  await expect(page.getByRole('button', { name: /Open Running session/ })).toBeVisible();
  await expect.poll(() => page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email].sessions[0], email))
    .toMatchObject({ start: Date.parse('2026-11-30T13:30:00+07:00'), area: 'Bandung, Coblong' });
});

test('registration preserves chosen location, sensitivities and activities across logins', async ({ page }) => {
  const email = 'new-member@example.org';
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: (_success: PositionCallback, failure: PositionErrorCallback) => failure({ code: 1 } as GeolocationPositionError),
    });
  });
  await page.route('**/api/v1/auth/register', async route => {
    expect(route.request().postDataJSON()).toMatchObject({ name: 'New Member', email });
    await route.fulfill({ status: 201, json: { name: 'New Member', email } });
  });
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'new-session', expires_in: 3600 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { name: 'New Member', email } }));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: '2026-12-08T07:00:00Z', periods: [], warning_status: 'available',
  } }));
  await page.goto('/');
  await page.getByText(/New to Aeriva/).click();
  await page.getByLabel('Full name', { exact: true }).fill('New Member');
  await page.locator('input[aria-label="Email"]:visible').fill(email);
  await page.locator('input[aria-label="Password"]:visible').fill('a-test-password');
  await page.getByLabel('Confirm password', { exact: true }).fill('a-test-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByText('Location access is off', { exact: true })).toBeVisible();
  await page.locator('input[aria-label="Search a city or district"]:visible').fill('coblong');
  await page.getByRole('button', { name: 'Bandung, Coblong', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Sun and UV', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Cycling', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('combobox', { name: 'Morning start', exact: true }).selectOption('06:30');
  await page.getByRole('combobox', { name: 'Morning end', exact: true }).selectOption('08:00');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByTestId('pen-aRXcR')).toHaveText('Bandung, Coblong');
  await expect(page.getByTestId('pen-kOxx2')).toHaveText('Sun and UV');
  await expect(page.getByTestId('pen-kASgk')).toHaveText('Cycling');
  await page.getByRole('button', { name: 'View outlook', exact: true }).click();
  await expect.poll(() => page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email]?.preferences, email))
    .toMatchObject({ area: 'Bandung, Coblong', city: 'Bandung', sensitivity: ['uv'], activities: ['Cycling'], departStart: '06:30', departEnd: '08:00' });
  await page.reload();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a-test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByText('Bandung, Coblong', { exact: true })).toBeVisible();
});

test('uses exact GPS points for Home and plans without sharing their location setting', async ({ page, context }) => {
  const email = 'location@example.org';
  const home = { lat: -8.647219, lon: 115.229871 };
  const destination = { lat: -8.781192, lon: 115.160084 };
  await page.clock.setFixedTime(new Date('2026-12-08T07:00:00Z'));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: home.lat, longitude: home.lon });
  await page.addInitScript(email => {
    if (!localStorage.getItem('aeriva:profile:v1')) localStorage.setItem('aeriva:profile:v1', JSON.stringify({
      email, profiles: { [email]: { name: 'GPS', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [] }, sessions: [] } },
    }));
  }, email);
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'gps-session', expires_in: 3600 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { name: 'GPS', email } }));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: '2026-12-08T07:00:00Z', warning_status: 'available',
    periods: [{ start: '2026-12-08T08:00:00Z', levels: { air: 0, heat: 0, uv: 0, rain: 0 }, indicators: [] }],
  } }));
  const forecastAt = (lat: number, lon: number) => page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname.endsWith('/planning-data') && url.searchParams.get('lat') === String(lat)
      && url.searchParams.get('lon') === String(lon);
  });
  const logIn = async () => {
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
  };
  const persisted = () => page.evaluate(email => {
    const { preferences, plans } = JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email];
    return { home: preferences.coordinates ?? null, plan: plans?.[0]?.coordinates ?? null };
  }, email);

  await page.goto('/');
  await logIn();
  await page.getByRole('button', { name: 'Choose forecast area', exact: true }).click();
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByTestId('pen-Pd1LT')).toHaveText('-8.6472, 115.2299');
  await Promise.all([forecastAt(home.lat, home.lon), page.getByRole('button', { name: 'Save location', exact: true }).click()]);
  await expect(page.getByText('Current location', { exact: true })).toBeVisible();

  await context.setGeolocation({ latitude: destination.lat, longitude: destination.lon });
  await page.getByRole('button', { name: 'Plan activity', exact: true }).click();
  await page.getByRole('button', { name: 'Change area', exact: true }).click();
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByTestId('pen-GYMGk')).toHaveText('-8.7812, 115.1601');
  await Promise.all([forecastAt(destination.lat, destination.lon), page.getByRole('button', { name: 'Use this area', exact: true }).click()]);
  await expect(page.getByRole('button', { name: 'Choose 15:00–15:30', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await expect.poll(persisted).toEqual({ home, plan: destination });

  await page.reload();
  await Promise.all([forecastAt(home.lat, home.lon), logIn()]);
  await page.getByRole('button', { name: 'Activities', exact: true }).click();
  await page.getByRole('button', { name: 'Open Running plan at 15:00', exact: true }).click();
  await Promise.all([forecastAt(destination.lat, destination.lon), page.getByRole('button', { name: 'Edit plan', exact: true }).click()]);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Choose forecast area', exact: true }).click();
  await page.getByLabel('Search a city or district').fill('coblong');
  await page.getByRole('button', { name: 'Bandung, Coblong', exact: true }).click();
  await Promise.all([forecastAt(-6.885, 107.6131), page.getByRole('button', { name: 'Save location', exact: true }).click()]);
  await expect.poll(persisted).toEqual({ home: null, plan: destination });
});

test('a weekly routine can skip one occurrence without dropping the next', async ({ page }) => {
  const email = 'routine@example.org';
  await page.clock.setFixedTime(new Date('2026-12-08T00:00:00Z'));
  await page.addInitScript(email => localStorage.setItem('aeriva:profile:v1', JSON.stringify({
    email, profiles: { [email]: { name: 'Routine', preferences: { city: 'Jakarta', activity: 'Lari', sensitivity: [] }, sessions: [] } },
  })), email);
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'routine-session', expires_in: 3600 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { name: 'Routine', email } }));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: '2026-12-08T00:00:00Z', periods: [], warning_status: 'available',
  } }));
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Activities', exact: true }).click();
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Weekly routine', exact: true }).click();
  await page.getByLabel('Routine start time').fill('08:15');
  await page.getByRole('button', { name: 'Save routine', exact: true }).click();
  await expect(page.getByText('08:15', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Skip session', exact: true }).click();
  await expect(page.getByText('No activities planned for this date.')).toBeVisible();
  await page.getByRole('button', { name: 'Thursday 10 December', exact: true }).click();
  await expect(page.getByText('08:15', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email], email))
    .toMatchObject({ routines: [{ days: [2, 4], time: '08:15' }], skippedOccurrences: [expect.stringMatching(/:2026-12-08$/)] });
});

test('keeps the original dashboard and detail charts while binding live forecast data', async ({ page }) => {
  const email = 'tester@example.org';
  const token = 'test-session-token';
  const password = 'test-password';
  await page.clock.setFixedTime(new Date('2026-12-08T10:30:00Z'));
  await page.addInitScript(email => {
    if (!localStorage.getItem('aeriva:profile:v1')) {
      localStorage.setItem('aeriva:profile:v1', JSON.stringify({
        email, profiles: { [email]: { name: 'Tester', preferences: { city: 'Jakarta' }, sessions: [] } },
      }));
    }
  }, email);
  await page.route('**/api/v1/auth/login', async route => {
    const data = route.request().postDataJSON();
    expect(data.email).toBe(email);
    if (data.password !== password) return route.fulfill({ status: 401, json: {} });
    await route.fulfill({ json: { access_token: token, expires_in: 3600 } });
  });
  await page.route('**/api/v1/auth/me', async route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
    await route.fulfill({ json: { id: 1, name: 'Tester', email } });
  });
  let failForecast = false;
  await page.route('**/api/v1/environment/planning-data?*', async route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
    if (failForecast) return route.abort();
    const start = new URL(route.request().url()).searchParams.get('start')!;
    const target = start.startsWith('2026-12-08T11') ? 42 : 64;
    await route.fulfill({ json: {
      generated_at: '2026-12-08T10:30:00Z', warning_status: 'unavailable',
      periods: [start, new Date(Date.parse(start) + 3600000).toISOString()].map((start, index) => ({
        start, levels: { air: 1, rain: 0 },
        indicators: [{ type: 'us_aqi', status: 'available', value: target + index * 6, unit: 'index' },
          { type: 'rain_amount', status: 'available', value: 0.3, unit: 'mm' }],
      })),
    } });
  });

  await page.goto('/?screen=I4T1y');
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('not-my-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByTestId('pen-VkQQl')).toHaveText('42');
  await expect(page.getByTestId('pen-sRhAf')).toHaveText('0.3');
  await expect(page.getByTestId('pen-Cw2z0')).toHaveText('—');
  await expect(page.getByTestId('pen-ZlmhH')).toBeVisible();
  await expect(page.getByTestId('pen-Qd2lO')).toBeAttached();
  expect(await page.getByTestId('pen-u2kM1').boundingBox()).toMatchObject({ x: 17, y: 356, width: 356, height: 172 });
  await expect(page.getByTestId('pen-AQtnE').locator(':scope > div')).toHaveCount(2);
  expect((await page.getByTestId('pen-sJNUb').boundingBox())!.height).toBeGreaterThan(0);
  await page.getByTestId('pen-LgLGQ').click();
  await expect(page.getByTestId('pen-XOcQZ')).toHaveText('42');
  await expect(page.getByTestId('pen-YIpiu')).toHaveText('18:00');
  await expect(page.getByTestId('pen-UVTQu')).toHaveText('19:00');
  await page.getByRole('button', { name: 'Wednesday 9 December', exact: true }).click();
  await expect(page.getByTestId('pen-XOcQZ')).toHaveText('64');
  failForecast = true;
  await page.getByRole('button', { name: 'Wednesday 9 December', exact: true }).click();
  await expect(page.getByTestId('pen-eSDf4')).toContainText('Previous forecast');
  await expect(page.getByTestId('pen-XOcQZ')).toHaveText('64');
  const thursday = page.getByRole('button', { name: 'Thursday 10 December', exact: true });
  await thursday.click();
  await expect(page.getByTestId('pen-eSDf4')).not.toContainText('Previous forecast');
  await expect(page.getByTestId('pen-XOcQZ')).toHaveText('—');
  failForecast = false;
  await thursday.click();
  await expect(page.getByTestId('pen-XOcQZ')).toHaveText('64');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  for (const [summary, detail, value] of [['jjBQd', 'RYnC2', '—'], ['ZAlVU', 'lwsj8', '—'], ['w3xNHB', 'lf8Em', '0.3']]) {
    await page.getByTestId(`pen-${summary}`).click();
    await expect(page.getByTestId(`pen-${detail}`)).toHaveText(value);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
  await page.getByTestId('pen-ntJL4').click();
  await expect(page.getByTestId('pen-D900YJ')).toHaveText('BMKG warnings unavailable');
  await page.reload();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
});

test('score factors and packing checklist are reachable from a scored plan', async ({ page }) => {
  const email = 'gear@example.org';
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date('2026-12-08T07:00:00Z'));
  await signInFixture(page, email, { hiddenGear: [] });
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: '2026-12-08T07:00:00Z', warning_status: 'available',
    periods: [
      { start: '2026-12-08T08:00:00Z', levels: { air: 0, heat: 0, uv: 0, rain: 0 }, indicators: [] },
      { start: '2026-12-08T09:00:00Z', levels: { air: 1, heat: 1, uv: 1, rain: 1 }, indicators: [] },
    ],
  } }));
  await logIn(page, email);
  await page.getByRole('button', { name: 'Plan activity', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose 15:00–15:30' })).toBeVisible();
  await page.getByRole('button', { name: 'View score details', exact: true }).click();
  const factors = page.getByRole('dialog', { name: 'Score factors', exact: true });
  await expect(factors.getByText('100/100', { exact: true })).toBeVisible();
  await factors.getByRole('button', { name: 'How scores work', exact: true }).click();
  const explanation = page.getByRole('dialog', { name: 'How scores work', exact: true });
  await expect(explanation.getByText('Not a safety rating.', { exact: true })).toBeAttached();
  await explanation.getByRole('button', { name: 'Close', exact: true }).click();
  await factors.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Check another time', exact: true }).click();
  await page.getByLabel('Hour', { exact: true }).fill('16');
  await page.getByLabel('Minute', { exact: true }).fill('15');
  await page.getByRole('button', { name: 'Score factors', exact: true }).click();
  await expect(factors.getByTestId('pen-I7wXG')).toHaveText('70/100');
  await expect(factors.getByTestId('pen-M2X1f')).toHaveText('70');
  await factors.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Use this time', exact: true }).click();
  await expect(page.getByTestId('pen-dwplG')).toHaveText('16:15');
  await page.getByRole('button', { name: 'Prepare gear', exact: true }).click();
  await page.getByRole('button', { name: /Water bottle/i }).click();
  await expect(page.getByText('1 of 5 packed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Gear settings', exact: true }).click();
  const manage = page.getByRole('dialog', { name: 'Manage checklist' });
  await manage.getByRole('button', { name: 'Hide water bottle', exact: true }).click();
  await expect(page.getByText('0 of 4 packed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Manage checklist items', exact: true }).click();
  await manage.getByRole('button', { name: 'Show water bottle', exact: true }).click();
  await expect(page.getByText('1 of 5 packed', { exact: true })).toBeVisible();
});

test('Discover and settings keep the right content, local preferences and sign-out state', async ({ page }) => {
  const email = 'settings@example.org';
  await signInFixture(page, email, {
    sessions: [{ id: 'session', activity: 'Lari', city: 'Jakarta', start: Date.parse('2026-12-08T04:00:00Z'),
      end: Date.parse('2026-12-08T04:25:00Z'), exposure: null, checkIn: { rating: 'Nyaman', tags: [], levels: {} } }],
  });
  await page.clock.setFixedTime(new Date('2026-12-08T07:00:00Z'));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: { periods: [] } }));
  await logIn(page, email);
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await page.getByRole('button', { name: 'Sun & UV', exact: true }).click();
  await page.getByRole('button', { name: 'Sun protection for a lunch walk', exact: true }).click();
  await expect(page.getByTestId('pen-YAlTh')).toHaveText('Sun protection for a lunch walk');
  await expect(page.getByRole('button', { name: /WHO · The ultraviolet/ })).toBeAttached();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await page.getByRole('button', { name: /^Edit profile/ }).click();
  await page.getByLabel('Full name', { exact: true }).fill('New Display Name');
  await page.getByRole('button', { name: 'Save display name', exact: true }).click();
  await expect(page.getByText('New Display Name', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.getByText('Notifications unavailable', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: /^Home screen widget/ }).click();
  await expect(page.getByText(/Android widget is not installed/)).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: /^Privacy & security/ }).click();
  await page.getByRole('button', { name: 'Haptics', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export my data', exact: true }).click();
  expect((await downloaded).suggestedFilename()).toBe('aeriva-local-data.json');
  await page.getByRole('button', { name: /^Comfort check-ins/ }).click();
  const clear = page.getByRole('dialog');
  await clear.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Comfort check-ins/ })).toContainText('1 check-in');
  await page.getByRole('button', { name: /^Comfort check-ins/ }).click();
  await clear.getByRole('button', { name: 'Clear check-ins', exact: true }).click();
  await expect.poll(() => page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email], email))
    .toMatchObject({ name: 'New Display Name', haptics: true, sessions: [{ id: 'session' }] });
  await expect.poll(() => page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email].sessions[0].checkIn, email))
    .toBeUndefined();
  await page.getByRole('button', { name: /^Log out/ }).click();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).email)).toBeNull();
});

test('requests password recovery without confirming an account and requires current password to delete it', async ({ page }) => {
  const email = 'account@example.org';
  await signInFixture(page, email);
  await page.route('**/api/v1/auth/password-reset', async route => {
    expect(route.request().postDataJSON()).toEqual({ email });
    await route.fulfill({ status: 202, json: { status: 'accepted' } });
  });
  await page.route('**/api/v1/auth/me', async route => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    expect(route.request().headers().authorization).toBe('Bearer test-session');
    return route.fulfill({ status: route.request().postDataJSON().password === 'test-password' ? 204 : 403 });
  });
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: { periods: [] } }));
  await page.goto('/');
  await page.getByRole('button', { name: /Forgot password/i }).click();
  await page.getByTestId('pen-qnelS').fill(email);
  await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
  const recovery = page.getByRole('dialog', { name: 'Check your email' });
  await expect(recovery.getByText(/If this email has an account/)).toBeVisible();
  await recovery.getByRole('button', { name: 'Close', exact: true }).click();
  await logIn(page, email);
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await page.getByRole('button', { name: /^Privacy & security/ }).click();
  await page.getByRole('button', { name: 'Delete account', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete online account' });
  await expect(dialog.getByRole('button', { name: 'Permanently delete account' })).toBeDisabled();
  await dialog.getByLabel('Current password').fill('wrong');
  await dialog.getByRole('button', { name: 'Permanently delete account' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('The password is incorrect.');
  await dialog.getByLabel('Current password').fill('test-password');
  await dialog.getByRole('button', { name: 'Permanently delete account' }).click();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aeriva:profile:v1')!)))
    .toMatchObject({ email: null, profiles: {}, detachedProfiles: [{ name: 'Tester' }] });
});

test('shows historical weather for the logged district without inventing unavailable factors', async ({ page }) => {
  const email = 'history@example.org', start = '2026-12-08T04:05:00.000Z', end = '2026-12-08T04:25:00.000Z';
  await page.clock.setFixedTime(new Date('2026-12-08T07:00:00Z'));
  await signInFixture(page, email, {
    sessions: [{ id: 'weather', activity: 'Lari', city: 'Bandung', area: 'Bandung, Coblong',
      start: Date.parse(start), end: Date.parse(end), exposure: null }],
  });
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: { periods: [] } }));
  await page.route('**/api/v1/environment/session-history?*', async route => {
    expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual({ lat: '-6.885', lon: '107.6131', start, end });
    await route.fulfill({ json: { periods: [{ start: '2026-12-08T04:00:00Z',
      indicators: [{ type: 'apparent_temperature', status: 'available', value: 28 }] }] } });
  });
  await logIn(page, email);
  await page.getByRole('button', { name: 'Activities', exact: true }).click();
  await page.getByRole('button', { name: 'Logged', exact: true }).click();
  await page.getByRole('button', { name: 'Open Running session at 11:05', exact: true }).click();
  await expect(page.getByText('Peak feels like: 28 °C', { exact: true })).toBeVisible();
  await expect(page.getByText('Peak hourly rain: Unavailable', { exact: true })).toBeVisible();
});

test('shows the late-evening hourly chart and compares saved commute windows against rain and BMKG', async ({ page }) => {
  const email = 'tester@example.org';
  await page.clock.setFixedTime(new Date('2026-12-08T14:30:00Z'));
  await page.addInitScript(email => {
    if (localStorage.getItem('aeriva:profile:v1')) return;
    localStorage.setItem('aeriva:profile:v1', JSON.stringify({
      email, profiles: { [email]: { name: 'Tester', preferences: { city: 'Jakarta', sensitivity: [] }, sessions: [] } },
    }));
  }, email);
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: 'test-session', expires_in: 3600 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { id: 1, name: 'Tester', email } }));
  await page.route('**/api/v1/environment/planning-data?*', route => {
    const { searchParams } = new URL(route.request().url());
    const start = Date.parse(searchParams.get('start')!);
    const end = Date.parse(searchParams.get('end')!);
    return route.fulfill({ json: {
      generated_at: '2026-12-08T14:30:00Z', warning_status: 'available', rain_mode: 'B',
      warnings: [{ headline: 'Uji peringatan cuaca', effective: '2026-12-09T00:00:00Z', expires: '2026-12-09T01:00:00Z' }],
      periods: Array.from({ length: (end - start) / 3600000 }, (_, i) => {
        const instant = new Date(start + i * 3600000);
        const wet = instant.getUTCHours() === 23;
        return { start: instant.toISOString(), levels: { air: 0, heat: 0, uv: 0, rain: wet ? 2 : 0 },
          indicators: [
            { type: 'us_aqi', status: 'available', value: 40 },
            { type: 'precipitation_probability', status: 'available', value: wet ? 90 : 15 },
            { type: 'rain_amount', status: 'available', value: wet ? 6 : 0 },
          ],
        };
      }),
    } });
  });
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByTestId('pen-AQtnE').locator(':scope > div')).toHaveCount(24);
  await expect(page.getByTestId('pen-Nw9xG')).toContainText('+1d');
  await expect(page.getByTestId('pen-XHyNW').locator(':scope > div')).toHaveCount(10);
  await page.getByTestId('pen-ntJL4').click();
  await expect(page.getByTestId('pen-G3oNR').locator(':scope > div')).toHaveCount(12);
  await expect(page.getByTestId('pen-h7HFU')).toContainText('Peak rain chance: 90%');
  await expect(page.getByTestId('pen-D900YJ')).toHaveText('Uji peringatan cuaca');
  await expect(page.getByText('Set a time range to compare your commute.')).toHaveCount(2);
  await page.getByRole('button', { name: 'Edit commute windows', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  const morningStart = page.getByRole('combobox', { name: 'Morning start', exact: true });
  const morningEnd = page.getByRole('combobox', { name: 'Morning end', exact: true });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  expect(await cancel.getByText('Cancel', { exact: true }).evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getClientRects().length;
  })).toBe(1);
  await morningStart.selectOption('06:00');
  await cancel.click();
  await page.getByRole('button', { name: 'Edit commute windows', exact: true }).click();
  await expect(morningStart).toHaveValue('');
  await morningStart.selectOption('06:00');
  await morningEnd.selectOption('05:00');
  await page.getByRole('button', { name: 'Save commute windows', exact: true }).click();
  await expect(page.getByText(/choose an end time after the start/i)).toBeVisible();
  await morningEnd.selectOption('09:00');
  await page.getByRole('combobox', { name: 'Evening start', exact: true }).selectOption('17:00');
  await page.getByRole('combobox', { name: 'Evening end', exact: true }).selectOption('20:00');
  await page.getByRole('button', { name: 'Save commute windows', exact: true }).click();
  await expect(page.getByTestId('pen-cNsbs')).toContainText('08:00 WIB');
  await expect(page.getByTestId('pen-k5Zlp')).toHaveText('Conditions are similar throughout your window.');
  const commuteTime = (await page.getByTestId('pen-cNsbs').boundingBox())!;
  expect((await page.getByTestId('pen-P590h').boundingBox())!.y).toBeGreaterThanOrEqual(commuteTime.y + commuteTime.height);
  await page.reload();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByTestId('pen-ntJL4').click();
  await expect(page.getByTestId('pen-cNsbs')).toContainText('08:00 WIB');
  await page.setViewportSize({ width: 320, height: 750 });
  const note = (await page.getByTestId('pen-P590h').boundingBox())!;
  expect(note.x + note.width).toBeLessThanOrEqual(320);
});

test('uses CourtSlot facilities and the selected slot to show AERIVA conditions', async ({ page }) => {
  const email = 'tester@example.org';
  const token = 'test-session-token';
  const facility = { id: 'park-a', name: 'Taman Uji CourtSlot', address: 'Bandung', type: 'park', status: 'open', location: { lat: -6.91, lon: 107.61 } };
  const withoutCoordinates = { ...facility, id: 'park-b', name: 'Taman Tanpa Koordinat', location: null };
  const start = '2026-12-09T01:00:00Z';
  const end = '2026-12-09T02:00:00Z';
  await page.clock.setFixedTime(new Date('2026-12-09T00:00:00Z'));
  await page.addInitScript(email => {
    localStorage.setItem('aeriva:profile:v1', JSON.stringify({
      email, profiles: { [email]: { name: 'Tester', preferences: { city: 'Jakarta' }, sessions: [] } },
    }));
  }, email);
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { access_token: token, expires_in: 3600 } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { id: 1, name: 'Tester', email } }));
  await page.route('**/api/v1/environment/planning-data?*', route => route.fulfill({ json: {
    generated_at: '2026-12-09T00:00:00Z', warning_status: 'available', periods: [],
  } }));
  let calendarCalls = 0;
  await page.route('**/api/facilities**', async route => {
    const { pathname, searchParams } = new URL(route.request().url());
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
    expect(route.request().headers()['x-api-key']).toBeUndefined();
    if (pathname === '/api/facilities') return route.fulfill({ json: {
      status: 'available', data: { items: [facility, withoutCoordinates], next_cursor: null },
    } });
    if (!pathname.endsWith('/availability')) return route.fulfill({ json: {
      status: 'available', data: pathname.endsWith('park-a') ? facility : withoutCoordinates,
    } });
    calendarCalls++;
    if (calendarCalls === 1) return route.fulfill({ json: { status: 'unavailable', http_status: 429 } });
    const empty = searchParams.get('start') === '2026-12-09T17:00:00.000Z';
    await route.fulfill({ json: { status: 'available', data: {
      facility_id: pathname.split('/')[3], updated_at: '2026-12-09T00:00:00Z', slots: empty ? [] : [
        { start, end, unit_id: 'unit-a', status: 'available', remaining_capacity: 1 },
        { start: end, end: '2026-12-09T03:00:00Z', unit_id: 'unit-a', status: 'full' },
      ],
    } } });
  });
  let assessments = 0;
  await page.route('**/api/v1/environment/assessment?*', async route => {
    const { searchParams } = new URL(route.request().url());
    expect(Object.fromEntries(searchParams)).toEqual({ lat: '-6.91', lon: '107.61', start, end });
    if (++assessments === 1) return route.fulfill({ status: 503, json: {} });
    await route.fulfill({ json: {
      generated_at: '2026-12-09T00:00:00Z', data_status: 'partial',
      periods: [{ start, end, assessment_status: 'insufficient_data', caution_level: null,
        indicators: [{ type: 'us_aqi', status: 'available', value: 42, unit: 'index' }] }],
    } });
  });
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Facilities', exact: true }).click();
  await page.getByRole('button', { name: 'Referensi kesehatan (pratinjau)' }).click();
  await expect(page.getByText('Healthcare reference · sample data.')).toBeAttached();
  await page.getByRole('button', { name: 'Kembali ke fasilitas publik' }).click();
  await page.getByRole('button', { name: facility.name }).click();
  await expect(page.getByText('Ketersediaan dari CourtSlot; bukan konfirmasi reservasi.')).toBeVisible();
  await expect(page.getByText('CourtSlot sedang menerima terlalu banyak permintaan.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
  await expect(page.getByText('Penuh', { exact: true })).toBeVisible();
  expect(assessments).toBe(0);
  await page.getByRole('button', { name: /^Cek kondisi slot/ }).click();
  await expect(page.getByText('AERIVA belum bisa diakses saat ini.')).toBeVisible();
  await expect(page.getByText('Sisa kapasitas: 1')).toBeVisible();
  await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
  await expect(page.getByText('Kualitas udara (US AQI): 42')).toBeVisible();
  await expect(page.getByText('Tingkat kewaspadaan belum tersedia', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Hari berikutnya' }).click();
  await expect(page.getByText('Tidak ada slot untuk tanggal ini.')).toBeVisible();
  await expect(page.getByText('Kualitas udara (US AQI): 42')).toHaveCount(0);
  await page.getByRole('button', { name: 'Kembali ke fasilitas publik' }).click();
  await page.getByRole('button', { name: withoutCoordinates.name }).click();
  await expect(page.getByText('CourtSlot belum menyediakan koordinat fasilitas.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Cek kondisi slot/ })).toHaveCount(0);
  expect(assessments).toBe(2);
});
