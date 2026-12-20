import assert from 'node:assert/strict';
import test from 'node:test';
import { checkProduction, checkCircleStatus, checkService } from './check-production-dependencies.mjs';

const circleContexts = [
  'ci/circleci: validate',
  'ci/circleci: recovery-docker',
  'ci/circleci: portable-postgres',
  'ci/circleci: portable-terraform'
];

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

test('CircleCI check requires all four current-commit jobs to pass', async () => {
  const fetchImpl = async () => jsonResponse(200, {
    statuses: circleContexts.map(context => ({ context, state: 'success' }))
  });
  await checkCircleStatus('owner', 'repo', 'commit', 'token', fetchImpl);
});

test('CircleCI check rejects missing and failed jobs', async () => {
  const fetchImpl = async () => jsonResponse(200, {
    statuses: [{ context: circleContexts[0], state: 'failure' }]
  });
  await assert.rejects(
    checkCircleStatus('owner', 'repo', 'commit', 'token', fetchImpl),
    /CircleCI gates failed/
  );
});

test('CircleCI check waits for statuses to appear on the current commit', async () => {
  const responses = [
    jsonResponse(200, { statuses: [{ context: circleContexts[0], state: 'pending' }] }),
    jsonResponse(200, {
      statuses: circleContexts.map(context => ({ context, state: 'success' }))
    })
  ];
  await checkCircleStatus(
    'owner',
    'repo',
    'commit',
    'token',
    async () => responses.shift(),
    1000,
    async () => {}
  );
});

test('service check requires liveness, readiness, and database health', async () => {
  const responses = [
    jsonResponse(200, { status: 'alive', service: 'unified7' }),
    jsonResponse(200, { status: 'ready', isReady: true }),
    jsonResponse(200, { status: 'ok' })
  ];
  await checkService('test', 'https://example.invalid/', async () => responses.shift());
});

test('service check rejects explicitly non-financial liveness even if other endpoints report ready', async () => {
  for (const state of [
    { mode: 'studio', financialReady: false },
    { mode: 'recovery', financialReady: false },
    { mode: 'studio' },
    { financialReady: false }
  ]) {
    const calls = [];
    await assert.rejects(checkService('test', 'https://example.invalid', async url => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path === '/api/healthz') return jsonResponse(200, { status: 'alive', service: 'unified7', ...state });
      if (path === '/api/runtime-readiness') return jsonResponse(200, { isReady: true });
      return jsonResponse(200, { status: 'ok' });
    }), /financial runtime unavailable/);
    assert.deepEqual(calls, ['/api/healthz']);
  }
});

test('service check rejects a recovery lock reported by readiness', async () => {
  const responses = [
    jsonResponse(200, { status: 'alive', service: 'unified7' }),
    jsonResponse(503, { mode: 'recovery', error: 'LEDGER_RECOVERY_LOCKED' })
  ];
  await assert.rejects(
    checkService('test', 'https://example.invalid', async () => responses.shift()),
    /readiness returned HTTP 503/
  );
});


const env = {
  GITHUB_TOKEN: 'fixture',
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_SHA: 'commit',
  SOVEREIGNS_URL: 'https://site.invalid',
  RENDER_URL: 'https://origin.invalid'
};

function fixture(failedHosts = []) {
  const requests = [];
  async function fetchImpl(url, { headers }) {
    const { hostname, pathname } = new URL(url);
    requests.push(hostname);
    if (hostname === 'api.github.com') {
      const state = failedHosts.includes(hostname) ? 'failure' : 'success';
      return jsonResponse(200, { statuses: circleContexts.map(context => ({ context, state })) });
    }
    assert.deepEqual(headers, {});
    if (failedHosts.includes(hostname)) return jsonResponse(503, {});
    if (pathname === '/api/healthz') return jsonResponse(200, { status: 'alive', service: 'unified7' });
    if (pathname === '/api/runtime-readiness') return jsonResponse(200, { isReady: true });
    assert.equal(pathname, '/api/health');
    return jsonResponse(200, { status: 'ok' });
  }
  return { requests, fetchImpl };
}

test('all three dependencies must succeed and GitHub credentials stay on GitHub', async () => {
  const { requests, fetchImpl } = fixture();
  await checkProduction(env, fetchImpl);
  assert.equal(requests.length, 7);
});

test('missing CI configuration still probes both services and fails the gate', async () => {
  const { requests, fetchImpl } = fixture();
  await assert.rejects(checkProduction({ ...env, GITHUB_TOKEN: '' }, fetchImpl), /GITHUB_TOKEN/);
  assert.equal(requests.filter(host => host === 'site.invalid').length, 3);
  assert.equal(requests.filter(host => host === 'origin.invalid').length, 3);
});

test('a failed public site cannot hide a healthy origin or pass deployment', async () => {
  const { requests, fetchImpl } = fixture(['site.invalid']);
  await assert.rejects(checkProduction(env, fetchImpl), /sovereigns.ca liveness failed/);
  assert.equal(requests.filter(host => host === 'origin.invalid').length, 3);
});

test('simultaneous CI and service failures are all reported', async () => {
  const { fetchImpl } = fixture(['api.github.com', 'site.invalid', 'origin.invalid']);
  await assert.rejects(checkProduction(env, fetchImpl), error => {
    assert.ok(error instanceof AggregateError);
    assert.equal(error.errors.length, 3);
    assert.match(error.message, /CircleCI gates failed/);
    assert.match(error.message, /sovereigns.ca liveness failed/);
    assert.match(error.message, /Render origin liveness failed/);
    return true;
  });
});
