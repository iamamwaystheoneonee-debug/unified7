import { secretsManager } from '../src/lib/secrets-manager.js';

// Read-only diagnostics. No credential, provider payload or exception is returned.
type Status = Record<string, string>;
const repositories = new Set(['iamamwaystheoneonee-debug/unified7', 'whenwerisee-spec/unified7']);
let cache: { owner: string; expires: number; result: Promise<Status> } | undefined;

async function secret(key: string): Promise<string> {
  const timeout = AbortSignal.timeout(2500);
  const unavailable = new Promise<never>((_, reject) => {
    timeout.addEventListener('abort', () => reject(new Error('Configuration timeout')), { once: true });
  });
  return (await Promise.race([secretsManager.getSecret(key), unavailable])).trim();
}

async function read(url: string, token?: string) {
  const response = await fetch(url, {
    method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
    headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Provider unavailable');
  }
  return response.json();
}

function commit(value: unknown): string {
  return typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) ? value : '';
}

async function github() {
  const repo = process.env.RUNNER_GITHUB_REPOSITORY?.trim() || 'iamamwaystheoneonee-debug/unified7';
  if (!repositories.has(repo)) return { state: 'REPOSITORY_UNSUPPORTED' };
  const token = await secret('RUNNER_GITHUB_TOKEN') || await secret('GITHUB_TOKEN');
  if (!token) return { state: 'NOT_CONFIGURED' };
  const data = await read('https://api.github.com/repos/' + repo + '/commits/main', token);
  const sha = commit(data?.sha);
  return { state: sha ? 'MAIN_READ' : 'UNVERIFIED', sha };
}

async function render() {
  const [token, id] = await Promise.all([secret('RENDER_API_KEY'), secret('RENDER_SERVICE_ID')]);
  if (!token || !/^srv-[a-z0-9]{8,64}$/.test(id)) return { state: 'NOT_CONFIGURED' };
  const rows = await read('https://api.render.com/v1/services/' + id + '/deploys?status=live&limit=1', token);
  const deploy = Array.isArray(rows) ? rows[0]?.deploy : null;
  if (deploy?.status !== 'live') return { state: 'NO_LIVE_DEPLOY_VERIFIED' };
  return { state: 'LIVE_DEPLOY_READ', sha: commit(deploy?.commit?.id) };
}

async function cloudflare() {
  const [token, id] = await Promise.all([secret('CLOUDFLARE_API_TOKEN'), secret('CLOUDFLARE_ZONE_ID')]);
  if (!token || !/^[a-f0-9]{32}$/i.test(id)) return 'NOT_CONFIGURED';
  const zone = await read('https://api.cloudflare.com/client/v4/zones/' + id, token);
  if (zone?.success !== true || zone.result?.id !== id || zone.result?.name !== 'sovereigns.ca') return 'UNVERIFIED';
  return zone.result.status === 'active' ? 'ZONE_ACTIVE' : 'ZONE_NOT_ACTIVE';
}

async function domain() {
  const health = await read('https://sovereigns.ca/api/healthz');
  if (health?.service !== 'unified7' || health.status !== 'alive') return 'UNVERIFIED';
  if (health.mode === 'studio') return 'STUDIO';
  if (health.mode === 'recovery') return 'RECOVERY';
  if (health.financialReady === false) return 'FINANCIAL_NOT_READY';
  const readiness = await read('https://sovereigns.ca/api/runtime-readiness').catch(() => null);
  if (readiness?.process !== 'alive') return 'ALIVE_ONLY';
  if (readiness.isReady === true && readiness.status === 'ready') return 'RUNTIME_READY';
  return readiness.isReady === false ? 'STANDBY' : 'ALIVE_ONLY';
}

async function discover(): Promise<Status> {
  const failed = () => ({ state: 'UNAVAILABLE', sha: '' });
  const [source, deploy, zone, site] = await Promise.all([
    github().catch(failed), render().catch(failed),
    cloudflare().catch(() => 'UNAVAILABLE'), domain().catch(() => 'UNAVAILABLE')
  ]);
  return {
    github: source.state, render: deploy.state, cloudflare: zone, domain: site,
    githubMainCommit: source.sha || 'UNKNOWN', renderLiveCommit: deploy.sha || 'UNKNOWN',
    revisionMatch: !source.sha || !deploy.sha ? 'UNKNOWN' : source.sha === deploy.sha ? 'MATCH' : 'DIFFERENT',
    checkedAt: new Date().toISOString()
  };
}

export async function infrastructureSync(user: any): Promise<Record<string, string>> {
  const denied = { github: 'OWNER_BINDING_REQUIRED', render: 'OWNER_BINDING_REQUIRED',
    cloudflare: 'OWNER_BINDING_REQUIRED', domain: 'OWNER_BINDING_REQUIRED' };
  if (typeof user?.id !== 'string' || !user.id.trim() || user.mfa !== true) return denied;
  const owner = await secret('SOVEREIGN_OWNER_USER_ID').catch(() => '');
  if (!owner || owner !== String(user.id)) return denied;
  if (!cache || cache.owner !== owner || Date.now() >= cache.expires) {
    cache = { owner, expires: Date.now() + 60000, result: discover() };
  }
  return { ...await cache.result };
}
