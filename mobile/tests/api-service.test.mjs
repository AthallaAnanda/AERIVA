import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiError, authenticate, courtSlotWindow, forecastDay, getFacilitySlots, getLiveOutlook, getPartnerCatalog,
  getPublicFacilities, getPublicFacility, getSlotAssessment, getLocalEvents, getLocalEvent, getEventOutlook, getVisitPreview,
} from '../src/ApiService.ts';

process.env.EXPO_PUBLIC_AERIVA_BASE_URL = 'https://core.example';
process.env.EXPO_PUBLIC_INTEGRATION_URL = 'https://integration.example';

test('LocalLoop reads use the integrator with JWT, reject nonpublished events and distinguish partner failure', async t => {
  const event = { id: 7, title: 'Community Day', status: 'published', event_format: 'in_person',
    latitude: -6.9, longitude: null, participants: ['private'] };
  let payload = { status: 'unavailable', http_status: 401 };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(payload));
  await assert.rejects(getLocalEvents('jwt-test'), { status: 503 });
  payload = { status: 'available', data: { items: [{ ...event, status: 'draft' }] } };
  await assert.rejects(getLocalEvents('jwt-test'), { status: 502 });
  payload = { status: 'available', data: { items: [event] } };
  assert.deepEqual(await getLocalEvents('jwt-test'), [{
    id: 7, title: 'Community Day', category: '', description: '', format: 'in_person', location: '', time: null, point: null,
  }]);
  payload = { status: 'available', data: { ...event, id: 9 } };
  await assert.rejects(getLocalEvent('jwt-test', 7), { status: 502 });
  payload = { event: { status: 'available', data: event }, environment: { status: 'location_required' } };
  assert.equal((await getEventOutlook('jwt-test', 7)).environment.status, 'location_required');
  const [url, request] = fetch.mock.calls.at(-1).arguments;
  assert.equal(url, 'https://integration.example/api/event-outlook?event_id=7');
  assert.equal(request.headers.Authorization, 'Bearer jwt-test');
  assert.equal(request.headers['X-API-Key'], undefined);
  assert.equal(request.method, 'GET');
});

test('visit preview uses the exact selected range and preserves successful sources when another fails', async t => {
  const start = '2026-12-09T04:00:00Z', end = '2026-12-09T05:00:00Z';
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    event: { status: 'available', data: { id: 7, title: 'Community Day', status: 'published' } },
    facility: { status: 'available', data: { id: 'park-a', name: 'Park', type: 'park', address: 'Bandung', status: 'open' } },
    availability: { status: 'unavailable', http_status: 429 },
    environment: { status: 'available', data: { generated_at: start, data_status: 'partial', periods: [] } },
    is_reservation_confirmation: false,
  }));
  const result = await getVisitPreview('jwt-test', 7, 'park-a', { start, end, unitId: 'unit', status: 'available', remaining: 1 });
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), { event_id: '7', facility_id: 'park-a', start, end });
  assert.equal(request.method, 'GET');
  assert.equal(result.event.data.title, 'Community Day');
  assert.equal(result.facility.data.name, 'Park');
  assert.deepEqual(result.availability, { status: 'unavailable', httpStatus: 429 });
  assert.equal(result.environment.data.partial, true);
});

test('uses the core-issued JWT, not the password, for authenticated endpoints', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/login')) return Response.json({ access_token: 'jwt-test', expires_in: 3600 });
    return Response.json({ email: 'demo@example.org', name: 'Demo User' });
  });

  const session = await authenticate('demo@example.org', 'test-password');
  const { calls } = fetch.mock;
  assert.equal(session.token, 'jwt-test');
  assert.equal(session.name, 'Demo User');
  assert.ok(session.expiresAt > Date.now());
  assert.equal(calls[0].arguments[0], 'https://core.example/api/v1/auth/login');
  assert.deepEqual(JSON.parse(calls[0].arguments[1].body), { email: 'demo@example.org', password: 'test-password' });
  assert.equal(calls[1].arguments[0], 'https://core.example/api/v1/auth/me');
  assert.equal(calls[1].arguments[1].headers.Authorization, 'Bearer jwt-test');
  assert.equal(calls[1].arguments[1].headers['X-API-Key'], undefined);
});

test('does not open a mock session after live login fails', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 401 }));
  await assert.rejects(authenticate('demo@example.org', 'wrong-password'), { status: 401, message: 'Email or password is incorrect.' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('explains rejected auth fields without showing the raw server response', async t => {
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.endsWith('/register')
    ? { error: { code: 'INVALID_REQUEST', message: 'Periksa parameter: body.name.' } }
    : { error: { code: 'INVALID_REQUEST', message: 'Periksa parameter: body.email.' } }, { status: 400 }));
  await assert.rejects(authenticate('demo@example.test', 'test-password'), {
    status: 400, message: 'Alamat email tidak diterima server. Periksa ejaan dan domain email.',
  });
  await assert.rejects(authenticate('demo@example.org', 'test-password', ''), {
    status: 400, message: 'Isi nama dengan 1–100 karakter.',
  });
});

test('does not display unexpected error text from the auth server', async t => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { code: 'OTHER', message: 'Internal details' } }, { status: 422 }));
  await assert.rejects(authenticate('demo@example.org', 'test-password'), {
    status: 422, message: 'Data login ditolak server. Periksa format email dan kata sandi.',
  });
});

test('plans from the next full UTC hour and preserves missing readings', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    generated_at: '2026-12-08T16:10:00Z', warning_status: 'unavailable',
    periods: [{
      start: '2026-12-08T17:00:00Z',
      indicators: [
        { type: 'us_aqi', value: 0, status: 'available', unit: 'index' },
        { type: 'uv_index', value: null, status: 'unavailable', unit: 'index' },
      ],
    }],
  }));
  const now = Date.parse('2026-12-08T16:59:59Z');
  const day = forecastDay(1, now);
  const data = await getLiveOutlook('jwt-test', 'Bandung, Coblong', day, now);
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.pathname, '/api/v1/environment/planning-data');
  assert.equal(url.searchParams.get('start'), '2026-12-08T17:00:00.000Z');
  assert.equal(url.searchParams.get('end'), '2026-12-09T17:00:00.000Z');
  assert.equal(url.searchParams.get('lat'), '-6.885');
  assert.equal(data.periods[0].values.air, 0);
  assert.equal(data.periods[0].values.uv, null);
  assert.match(data.warning, /could not be checked/);
  await assert.rejects(getLiveOutlook('jwt-test', 'Unknown area', day, now), { status: 422 });
  await assert.rejects(getLiveOutlook('jwt-test', 'Bandung, Coblong', forecastDay(6, now), now), { status: 422 });
  assert.equal(fetch.mock.callCount(), 1);
});

test('requests 24 hourly periods even when today has only two hours left in WIB', async t => {
  const now = Date.parse('2026-12-08T14:30:00Z');
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    const { searchParams } = new URL(url);
    const start = Date.parse(searchParams.get('start'));
    const end = Date.parse(searchParams.get('end'));
    return Response.json({
      generated_at: new Date(now).toISOString(), rain_mode: 'B', warning_status: 'available',
      warnings: [{ headline: 'BMKG forecast warning', effective: '2026-12-09T00:00:00Z', expires: '2026-12-09T01:00:00Z' }],
      periods: Array.from({ length: (end - start) / 3600000 }, (_, i) => ({
        start: new Date(start + i * 3600000).toISOString(), indicators: [],
      })),
    });
  });
  const data = await getLiveOutlook('jwt-test', 'Bandung, Coblong', forecastDay(0, now), now);
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.searchParams.get('start'), '2026-12-08T15:00:00.000Z');
  assert.equal(url.searchParams.get('end'), '2026-12-09T15:00:00.000Z');
  assert.equal(data.periods.length, 24);
  assert.equal(data.rainMode, 'B');
  assert.equal(data.warning, null);
  assert.equal(data.warnings.length, 1);
});

test('uses supplied coordinates without snapping to a reference district', async t => {
  const now = Date.parse('2026-12-08T07:00:00Z');
  const day = forecastDay(0, now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    generated_at: new Date(now).toISOString(), warning_status: 'available', periods: [],
  }));
  await getLiveOutlook('jwt-test', { lat: -8.647219, lon: 115.229871 }, day, now);
  const { searchParams } = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(searchParams.get('lat'), '-8.647219');
  assert.equal(searchParams.get('lon'), '115.229871');
  await assert.rejects(getLiveOutlook('jwt-test', { lat: 91, lon: 115 }, day, now), { status: 422 });
  await assert.rejects(getLiveOutlook('jwt-test', { lat: 0, lon: NaN }, day, now), { status: 422 });
  assert.equal(fetch.mock.callCount(), 1);
});

test('keeps empty and unavailable partner catalogs distinct', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url => Response.json(url.endsWith('/events')
    ? { status: 'available', data: { items: [] } } : { status: 'unavailable', http_status: 429 }));
  assert.deepEqual(await getPartnerCatalog('jwt-test', 'LocalLoop'), { status: 'available', count: 0 });
  assert.deepEqual(await getPartnerCatalog('jwt-test', 'CourtSlot'), { status: 'unavailable' });
  for (const { arguments: [url, options] } of fetch.mock.calls) {
    assert.equal(new URL(url).origin, 'https://integration.example');
    assert.deepEqual(options.headers, { Accept: 'application/json', Authorization: 'Bearer jwt-test' });
  }
});

test('reports a connection failure instead of replacing real readings with samples', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError(); });
  await assert.rejects(getLiveOutlook('jwt-test', 'Bandung, Coblong', forecastDay(1)), error =>
    error instanceof ApiError && error.status === 0);
});

test('requests a WIB day from CourtSlot and assesses only the chosen slot at the facility', async t => {
  const range = courtSlotWindow(0, Date.parse('2026-12-08T17:10:00Z'));
  assert.deepEqual(range, { start: '2026-12-08T17:00:00.000Z', end: '2026-12-09T17:00:00.000Z' });
  const facility = { id: 'fac-1', name: 'Taman', address: 'Bandung', type: 'park', status: 'open', location: { lat: -6.91, lon: 107.61 } };
  const slot = { start: '2026-12-09T08:00:00+07:00', end: '2026-12-09T09:00:00+07:00' };
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/assessment')) return Response.json({
      generated_at: '2026-12-08T17:10:00Z', data_status: 'partial',
      periods: [{ ...slot, assessment_status: 'insufficient_data', caution_level: null,
        indicators: [{ type: 'us_aqi', value: 0, status: 'available', unit: 'index' }] }],
    });
    return Response.json({ status: 'available', data: pathname.endsWith('/availability')
      ? { facility_id: facility.id, updated_at: '2026-12-08T17:10:00Z',
          slots: [{ ...slot, unit_id: 'unit-1', status: 'available', remaining_capacity: 1 }] }
      : pathname.endsWith('/facilities') ? { items: [facility], next_cursor: null } : facility });
  });
  assert.deepEqual((await getPublicFacilities('jwt-test')).items, [facility]);
  const detail = await getPublicFacility('jwt-test', facility.id);
  const { slots } = await getFacilitySlots('jwt-test', detail.id, range);
  const result = await getSlotAssessment('jwt-test', detail.location, slots[0]);
  assert.equal(result.partial, true);
  assert.equal(result.periods[0].caution, null);
  assert.equal(result.periods[0].readings[0].value, 0);
  const urls = fetch.mock.calls.map(({ arguments: [url, options] }) => {
    assert.deepEqual(options.headers, { Accept: 'application/json', Authorization: 'Bearer jwt-test' });
    return new URL(url);
  });
  assert.equal(urls[0].origin, 'https://integration.example');
  assert.equal(urls[1].pathname, '/api/facilities/fac-1');
  assert.deepEqual(Object.fromEntries(urls[2].searchParams), range);
  assert.equal(urls[3].origin, 'https://core.example');
  assert.equal(urls[3].pathname, '/api/v1/environment/assessment');
  assert.deepEqual(Object.fromEntries(urls[3].searchParams), { lat: '-6.91', lon: '107.61', ...slot });
});

test('distinguishes partner errors from expired app sessions and validates slot responses', async t => {
  const responses = [
    Response.json({ status: 'unavailable', http_status: 401 }),
    Response.json({ status: 'unavailable', http_status: 429 }),
    Response.json({}, { status: 401 }),
    Response.json({ status: 'available', data: { facility_id: 'fac-1', updated_at: '2026-12-09T00:00:00Z',
      slots: [{ start: '2026-12-09T08:00:00', end: '2026-12-09T09:00:00', unit_id: 'u', status: 'available' }],
    } }),
  ];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  await assert.rejects(getPublicFacilities('jwt-test'), { status: 503, message: 'CourtSlot belum bisa diakses saat ini.' });
  await assert.rejects(getPublicFacilities('jwt-test'), { status: 429 });
  await assert.rejects(getPublicFacilities('jwt-test'), { status: 401 });
  await assert.rejects(getFacilitySlots('jwt-test', 'fac-1', courtSlotWindow(0, Date.parse('2026-12-09'))), { status: 502 });
});
