import { expect, test } from '@playwright/test';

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

test('registration preserves chosen location, sensitivities and activities across logins', async ({ page }) => {
  const email = 'new-member@example.org';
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
  await page.getByLabel('Search a city or district').fill('coblong');
  await page.getByRole('button', { name: 'Bandung, Coblong', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Sun and UV', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Cycling', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByTestId('pen-aRXcR')).toHaveText('Bandung, Coblong');
  await expect(page.getByTestId('pen-kOxx2')).toHaveText('Sun and UV');
  await expect(page.getByTestId('pen-kASgk')).toHaveText('Cycling');
  await page.getByRole('button', { name: 'View outlook', exact: true }).click();
  await expect.poll(() => page.evaluate(email => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles[email]?.preferences, email))
    .toMatchObject({ area: 'Bandung, Coblong', city: 'Bandung', sensitivity: ['uv'], activities: ['Cycling'] });
  await page.reload();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a-test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByText('Bandung, Coblong', { exact: true })).toBeVisible();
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
  await page.reload();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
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
  await page.getByLabel('Morning start', { exact: true }).fill('06:00');
  await page.getByLabel('Morning end', { exact: true }).fill('05:00');
  await page.getByRole('button', { name: 'Save commute windows', exact: true }).click();
  await expect(page.getByText(/enter an end time after the start/)).toBeVisible();
  await page.getByLabel('Morning end', { exact: true }).fill('09:00');
  await page.getByLabel('Evening start', { exact: true }).fill('17:00');
  await page.getByLabel('Evening end', { exact: true }).fill('20:00');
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
