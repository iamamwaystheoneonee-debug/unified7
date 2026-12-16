#!/usr/bin/env node
// Node 20+ in Termux: node ops/agents/termux-account-preflight.mjs [https://host]
// No login, redirects, cookies, file I/O or mutation. Does not establish account ownership.
function originFor(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' ||
      u.search || u.hash || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(raw)) throw Error();
  return u.origin;
}

async function inspect(get) {
  const [live, info] = await get('/api/healthz');
  if (info?.mode === 'studio') return 'STUDIO_ONLY';
  if (info?.mode === 'recovery') return 'RECOVERY_LOCKED';
  if (live !== 200 || info?.service !== 'unified7' || info.status !== 'alive' || info.mode) return 'LIVENESS_FAILED';
  const [db, health] = await get('/api/health');
  if (db !== 200 || health?.status !== 'ok') return 'HEALTH_FAILED';
  const [auth, session] = await get('/api/auth/session');
  if (auth !== 401 || session?.error !== 'UNAUTHORIZED_ACCESS') return 'SESSION_GUARD_UNCONFIRMED';
  const [runtime, readiness] = await get('/api/runtime-readiness');
  if (runtime !== 200 || readiness?.process !== 'alive') return 'READINESS_UNAVAILABLE';
  if (readiness.status === 'standby' && readiness.isReady === false) return 'ACCOUNT_ROUTES_PRESENT_RUNTIME_STANDBY';
  if (readiness.status !== 'ready' || readiness.isReady !== true) return 'READINESS_UNAVAILABLE';
  return 'ACCOUNT_ROUTES_PRESENT_RUNTIME_READY';
}

async function main() {
  let step = 'HTTPS_ORIGIN_REQUIRED';
  try {
    if (process.argv.length > 3 || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw Error();
    const base = originFor(process.argv[2] || process.env.VITE_API_BASE_URL || process.env.VITE_API_BASE || 'https://sovereigns.ca');
    const result = await inspect(async path => {
      step = 'REQUEST_FAILED ' + path;
      const res = await fetch(base + path, {
        method: 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(20000), headers: { Accept: 'application/json' }
      });
      if (!/^application\/json\b/i.test(res.headers.get('content-type') || '')) throw Error();
      let size = 0;
      const chunks = [];
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > 65536) throw Error();
        chunks.push(chunk);
      }
      return [res.status, JSON.parse(Buffer.concat(chunks).toString('utf8'))];
    });
    console.log(result);
    console.log('Anonymous checks only. Login, account identity, ledger contents and signing remain untested.');
    if (result !== 'ACCOUNT_ROUTES_PRESENT_RUNTIME_READY') process.exitCode = 1;
  } catch {
    console.error(step);
    process.exitCode = 2;
  }
}

await main();
