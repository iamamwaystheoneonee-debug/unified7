import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCircleStatus, checkService } from './check-production-dependencies.mjs';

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

test('service check rejects a recovery-only deployment', async () => {
  const responses = [
    jsonResponse(200, { status: 'alive', service: 'unified7', mode: 'recovery', financialReady: false }),
    jsonResponse(503, { mode: 'recovery', error: 'LEDGER_RECOVERY_LOCKED' })
  ];
  await assert.rejects(
    checkService('test', 'https://example.invalid', async () => responses.shift()),
    /readiness returned HTTP 503/
  );
});
