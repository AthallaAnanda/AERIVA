import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authenticate, getPlanningData, userDataRequest } from '../src/coreApi.ts';

test('registration is followed by login and returns the server token', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return new Response(JSON.stringify(calls.length === 1 ? { id: 1 } : {
      access_token: 'test-token', token_type: 'bearer', expires_in: 3600,
    }), { status: calls.length === 1 ? 201 : 200 });
  };
  try {
    const session = await authenticate('user@example.com', 'example-password', 'Example');
    assert.match(calls[0].url, /auth\/register$/);
    assert.match(calls[1].url, /auth\/login$/);
    assert.equal(calls[1].body.email, 'user@example.com');
    assert.equal(session.access_token, 'test-token');
  } finally { globalThis.fetch = original; }
});

test('planning request uses the user bearer token and preserves unavailable readings', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.match(url, /planning-data\?/);
    assert.equal(options.headers.Authorization, 'Bearer session-token');
    return new Response(JSON.stringify({ periods: [{ indicators: [{ type: 'uv_index', value: null }] }], warning_status: 'unavailable' }), { status: 200 });
  };
  try {
    const data = await getPlanningData('session-token', -6.9, 107.6, new Date('2026-11-29T10:00:00Z'), new Date('2026-11-29T11:00:00Z'));
    assert.equal(data.periods[0].indicators[0].value, null);
    assert.equal(data.warning_status, 'unavailable');
  } finally { globalThis.fetch = original; }
});

test('invalid credentials do not create a local session', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  try { await assert.rejects(authenticate('user@example.com', 'wrong-password'), /kata sandi salah/); }
  finally { globalThis.fetch = original; }
});

test('account data uses bearer auth and reports conflicts without retrying', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.match(url, /\/api\/v1\/user-data$/);
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(JSON.parse(options.body).revision, 3);
    return new Response('{}', { status: 409 });
  };
  try {
    await assert.rejects(userDataRequest('test-token', { revision: 3, data: { sessions: [] } }), /ditimpa/);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});
