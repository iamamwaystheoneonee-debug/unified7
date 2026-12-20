import { pathToFileURL } from 'node:url';

const requiredCircleContexts = [
  'ci/circleci: validate',
  'ci/circleci: recovery-docker',
  'ci/circleci: portable-postgres',
  'ci/circleci: portable-terraform'
];

async function fetchJson(url, headers = {}, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(12_000)
    });
  } catch (error) {
    throw new Error(`Request failed for ${url}: ${error.message}`, { cause: error });
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Non-JSON response from ${url} (HTTP ${response.status})`, { cause: error });
  }
  return { status: response.status, payload };
}

export async function checkCircleStatus(
  owner,
  repository,
  commit,
  token,
  fetchImpl = fetch,
  waitMs = 0,
  delay = ms => new Promise(resolve => setTimeout(resolve, ms))
) {
  const url = `https://api.github.com/repos/${owner}/${repository}/commits/${commit}/status`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const deadline = Date.now() + waitMs;
  while (true) {
    const { status, payload } = await fetchJson(url, headers, fetchImpl);
    if (status !== 200) {
      throw new Error(`GitHub commit status API returned HTTP ${status}`);
    }

    const contexts = new Map((payload.statuses || []).map(({ context, state }) => [context, state]));
    const failed = requiredCircleContexts.filter(context =>
      ['error', 'failure'].includes(contexts.get(context))
    );
    if (failed.length > 0) {
      const details = requiredCircleContexts
        .map(context => `${context}=${contexts.get(context) || 'missing'}`)
        .join(', ');
      throw new Error(`CircleCI gates failed: ${details}`);
    }
    if (requiredCircleContexts.every(context => contexts.get(context) === 'success')) {
      console.log(`PASS CircleCI: all four required jobs succeeded for ${commit.slice(0, 12)}`);
      return;
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      const details = requiredCircleContexts
        .map(context => `${context}=${contexts.get(context) || 'missing'}`)
        .join(', ');
      throw new Error(`CircleCI gates did not finish in time: ${details}`);
    }
    await delay(Math.min(10_000, remaining));
  }
}

export async function checkService(label, baseUrl, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/+$/, '');
  const health = await fetchJson(`${base}/api/healthz`, {}, fetchImpl);
  if (health.status !== 200 || health.payload.status !== 'alive' || health.payload.service !== 'unified7') {
    throw new Error(`${label} liveness failed (HTTP ${health.status})`);
  }

  // Liveness is not proof of financial application availability. The public
  // Studio and recovery servers intentionally return 200 while account APIs are closed.
  const { mode, financialReady } = health.payload;
  if (mode === 'studio' || mode === 'recovery' || financialReady === false) {
    const publicMode = mode === 'studio' || mode === 'recovery' ? mode : 'not-ready';
    throw new Error(`${label} financial runtime unavailable (${publicMode})`);
  }

  const readiness = await fetchJson(`${base}/api/runtime-readiness`, {}, fetchImpl);
  if (readiness.status !== 200) {
    throw new Error(`${label} readiness returned HTTP ${readiness.status}`);
  }
  if (readiness.payload.isReady !== true) {
    const missing = readiness.payload.missingConfig || [];
    throw new Error(`${label} is alive but not ready: ${missing.join(', ') || 'readiness is not true'}`);
  }

  const database = await fetchJson(`${base}/api/health`, {}, fetchImpl);
  if (database.status !== 200 || database.payload.status !== 'ok') {
    throw new Error(`${label} database health failed (HTTP ${database.status})`);
  }
  console.log(`PASS ${label}: liveness, application readiness, and database health`);
}

async function checkCI(env, fetchImpl) {
  const token = env.GITHUB_TOKEN?.trim();
  const repository = env.GITHUB_REPOSITORY?.trim();
  const commit = env.GITHUB_SHA?.trim();
  if (!token || !repository?.includes('/') || !commit) {
    throw new Error('GITHUB_TOKEN, GITHUB_REPOSITORY, and GITHUB_SHA are required');
  }

  const [owner, name] = repository.split('/', 2);
  const circleWaitMs = Number(env.CIRCLE_STATUS_WAIT_MS || 0);
  await checkCircleStatus(owner, name, commit, token, fetchImpl, circleWaitMs);
}

export async function checkProduction(env, fetchImpl = fetch) {
  // Collect both public probes even when CI fails or its configuration is missing.
  const results = await Promise.allSettled([
    checkCI(env, fetchImpl),
    checkService('sovereigns.ca', env.SOVEREIGNS_URL || 'https://www.sovereigns.ca', fetchImpl),
    checkService('Render origin', env.RENDER_URL || 'https://unified7-wszf.onrender.com', fetchImpl)
  ]);
  const failures = results.filter(result => result.status === 'rejected').map(result => result.reason);
  if (failures.length) {
    throw new AggregateError(failures, failures.map(error => error.message).join('\nFAIL '));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkProduction(process.env).catch(error => {
    console.error(`FAIL ${error.message}`);
    process.exitCode = 1;
  });
}
