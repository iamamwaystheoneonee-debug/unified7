import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const HEALTH_URL = 'http://127.0.0.1:3000/api/healthz';
const prefixes = ['/data/data/com.termux/files/usr', '/data/user/0/com.termux/files/usr'];
const scriptPath = fileURLToPath(import.meta.url);

export function nativePaths(env = process.env, executable = process.execPath, platform = process.platform) {
  const prefix = path.resolve(env.PREFIX || '/');
  const home = path.resolve(env.HOME || '/');
  if (platform !== 'android' || !prefixes.includes(prefix) ||
      home !== prefix.replace(/\/usr$/, '/home') ||
      path.resolve(executable) !== path.join(prefix, 'bin', 'node')) {
    throw new Error('Run UNIFIED7 supervisor from native Termux only.');
  }
  return { prefix, home, repo: path.join(home, 'unified7'), base: path.join(home, '.unified7') };
}

export async function health(fetcher = fetch, url = HEALTH_URL) {
  try {
    const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(1800) });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.service === 'unified7' && body?.status === 'alive';
  } catch { return false; }
}

export function portBusy(port = 3000) {
  return new Promise(resolve => {
    let settled = false;
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const finish = busy => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(1300);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(true));
    socket.once('error', error => finish(error.code !== 'ECONNREFUSED'));
  });
}

// Inspect only process identity and paths, never log arguments or environments.
// Refuse to start if the existing native server is still booting.
export function existingStartup(repo, proc = '/proc') {
  let entries;
  try { entries = fs.readdirSync(proc); } catch { return true; }
  for (const id of entries) {
    if (!/^\d+$/.test(id) || Number(id) === process.pid) continue;
    try {
      const dir = path.join(proc, id);
      const cwd = fs.readlinkSync(path.join(dir, 'cwd'));
      if (path.resolve(cwd) !== path.resolve(repo)) continue;
      const argv = fs.readFileSync(path.join(dir, 'cmdline'), 'utf8').split('\0');
      if (argv.includes('start.cjs') || argv.includes(path.join(repo, 'start.cjs'))) return true;
    } catch { /* processes can exit between reads, or belong to another UID */ }
  }
  return false;
}

export function haveArtifacts(repo) {
  try {
    return ['start.cjs', 'dist/server.cjs', 'dist/index.html'].every(name => {
      const item = fs.statSync(path.join(repo, name));
      return item.isFile() && item.size > 0;
    });
  } catch { return false; }
}

export function serverEnvironment(env = process.env, home) {
  return { ...env, HOME: home, SOVEREIGN_BIND_HOST: '127.0.0.1', PORT: '3000', PAYOUT_QUEUE_WORKER_ENABLED: 'false' };
}

export async function runCycle({ probe, busy, existing, artifacts, start }) {
  if (await probe()) return 'healthy';
  if (await busy() || await existing()) return 'existing';
  if (!await artifacts()) return 'missing-build';
  // Recheck immediately before spawning, including a startup that began
  // while a previous probe was running. Never stop another process.
  if (await probe()) return 'healthy';
  if (await busy() || await existing()) return 'existing';
  await start();
  return 'started';
}

function startExisting(paths) {
  const logs = path.join(paths.base, 'logs');
  const filename = path.join(logs, 'server-supervised-' + new Date().toISOString().replace(/[:.]/g, '-') + '.log');
  const fd = fs.openSync(filename, 'wx', 0o600);
  try {
    const child = spawn(process.execPath, [path.join(paths.repo, 'start.cjs')], {
      cwd: paths.repo, env: serverEnvironment(process.env, paths.home),
      detached: true, stdio: ['ignore', fd, fd]
    });
    return new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', () => { child.unref(); resolve(); });
    });
  } finally { fs.closeSync(fd); }
}

async function supervisor(paths) {
  // Do not create or replace any ledger, wallet, PIN or credential material.
  fs.mkdirSync(path.join(paths.base, 'logs'), { recursive: true, mode: 0o700 });
  const wake = spawnSync(path.join(paths.prefix, 'bin', 'termux-wake-lock'), [], { stdio: 'ignore', timeout: 3000 });
  if (wake.status !== 0) console.warn('Termux wake lock unavailable; Android may suspend the process.');
  let stopping = false;
  process.once('SIGINT', () => { stopping = true; });
  process.once('SIGTERM', () => { stopping = true; });
  console.info('UNIFIED7 local server supervisor active; no automatic payouts on supervised starts.');
  let previous = '';
  while (!stopping) {
    let result;
    try {
      result = await runCycle({ probe: health, busy: portBusy, existing: () => existingStartup(paths.repo),
        artifacts: () => haveArtifacts(paths.repo), start: () => startExisting(paths) });
    } catch { result = 'startup-error'; }
    if (result !== previous || result === 'started') console.info(new Date().toISOString(), result);
    previous = result;
    // Wait longer after starting/failing so that initialization can finish.
    if (!stopping) await sleep(result === 'healthy' ? 15000 : 30000);
  }
  // Leaving a running server alone protects an active PIN session.
}

async function main() {
  const paths = nativePaths();
  if (!fs.existsSync(paths.repo)) throw new Error('Existing UNIFIED7 repository not found; no replacement created.');
  fs.mkdirSync(paths.base, { recursive: true, mode: 0o700 });
  process.umask(0o077);
  if (process.argv[2] === '--under-lock') return supervisor(paths);
  if (process.argv.length !== 2) throw new Error('Usage: node local-supervisor.mjs');
  // --no-fork keeps the lock attached to the supervisor itself. Node's spawn
  // passes only the explicitly configured stdio descriptors to the server.
  const child = spawn(path.join(paths.prefix, 'bin', 'flock'),
    ['-n', '-E', '73', '-F', path.join(paths.base, 'server-supervisor.lock'), process.execPath, scriptPath, '--under-lock'],
    { stdio: 'inherit' });
  child.on('error', () => { console.error('Could not acquire supervisor lock.'); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
