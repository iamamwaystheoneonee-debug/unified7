import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getApiBase, buildApiUrl, safeJsonFetch, requestLocalPin } from './api-client.ts';

const originalFetch = globalThis.fetch;
function page(location, override = 'https://alternate-backend.invalid') {
  globalThis.window = { location: new URL(location) };
  globalThis.localStorage = { getItem: key => key === 'sovereign_custom_api_base' ? override : null };
}
afterEach(() => { delete globalThis.window; delete globalThis.localStorage; globalThis.fetch = originalFetch; });

test('local port 3000 ignores a stale backend override for the session and assets', () => {
  page('http://127.0.0.1:3000/u7');
  assert.equal(getApiBase(), 'http://127.0.0.1:3000');
  assert.equal(buildApiUrl('/api/auth/session'), 'http://127.0.0.1:3000/api/auth/session');
  assert.equal(buildApiUrl('/api/assets/unified'), 'http://127.0.0.1:3000/api/assets/unified');
});
test('localhost and IPv6 loopback are accepted for the local interface', () => {
  page('http://localhost:3000/u7/');
  assert.equal(getApiBase(), 'http://localhost:3000');
  page('http://[::1]:3000/u7');
  assert.equal(buildApiUrl('/api/auth/pin/status'), 'http://[::1]:3000/api/auth/pin/status');
});
test('other hosted or native virtual origins cannot receive local-only PIN requests', async () => {
  for (const url of ['https://sovereigns.ca/u7', 'https://localhost/u7', 'http://127.0.0.1.example.invalid/u7']) {
    page(url);
    globalThis.fetch = () => assert.fail('PIN request must not leave original local origin');
    await assert.rejects(safeJsonFetch('/api/auth/pin/enroll', { method: 'POST' }), /original local UNIFIED7/);
  }
});
test('non-UNIFIED7 development pages and hosted APIs keep their configured backend', () => {
  page('http://localhost:5173/');
  assert.equal(getApiBase(), 'https://alternate-backend.invalid');
  page('https://sovereigns.ca/');
  assert.equal(getApiBase(), 'https://alternate-backend.invalid');
});
test('PIN POST ignores caller redirects and uses only same-origin session credentials', async () => {
  page('http://127.0.0.1:3000/u7');
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:3000/api/auth/pin/enroll');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    return { ok: true, headers: new Headers(), text: async () => '{"success":true}' };
  };
  assert.deepEqual(await safeJsonFetch('/api/auth/pin/enroll', { method: 'POST', redirect: 'follow', credentials: 'include' }), { success: true });
  assert.equal(calls, 1);
});
test('ambiguous network failure never automatically retries a one-time PIN request', async () => {
  page('http://127.0.0.1:3000/u7');
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new TypeError('Failed to fetch'); };
  await assert.rejects(safeJsonFetch('/api/auth/pin/unlock', { method: 'POST' }), /Network Error/);
  assert.equal(calls, 1);
});

test('the PIN screen helper preserves the local session and rejects redirecting its enrollment body', async () => {
  page('http://127.0.0.1:3000/u7');
  let calls = 0;
  const fixture = { challengeId: 'fixture-challenge', signature: 'fixture-signature', pin: '87654321' };
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:3000/api/auth/pin/enroll');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Authorization, 'Bearer fixture-session');
    assert.deepEqual(JSON.parse(options.body), fixture);
    // A redirect/network failure must not repeat or leave the same-origin request.
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(requestLocalPin('/api/auth/pin/enroll', 'fixture-session', fixture), /Network Error/);
  assert.equal(calls, 1);
});
test('the PIN screen status request never sends a PIN body or falls back to a hosted rail', async () => {
  page('http://127.0.0.1:3000/u7');
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:3000/api/auth/pin/status');
    assert.equal(options.method, 'GET');
    assert.equal(options.body, undefined);
    assert.equal(options.redirect, 'error');
    return { ok: true, headers: new Headers(), text: async () => '{"enrolled":false}' };
  };
  assert.deepEqual(await requestLocalPin('/api/auth/pin/status', null), { enrolled: false });
  await assert.rejects(requestLocalPin('/api/auth/pin/enroll', null), /Invalid local PIN request/);
  page('https://sovereigns.ca/u7', 'http://127.0.0.1:3000');
  await assert.rejects(requestLocalPin('/api/auth/pin/enroll', 'fixture-session', {}), /original local UNIFIED7/);
  assert.equal(calls, 1);
});
