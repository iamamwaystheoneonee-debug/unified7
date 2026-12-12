import { spawnSync } from 'node:child_process';
import { readdirSync, statSync, unlinkSync } from 'node:fs';

const directory = '/archives';
const interval = Number(process.env.PORTABLE_BACKUP_INTERVAL_MS || 21_600_000);
if (!Number.isSafeInteger(interval) || interval < 3_600_000) throw new Error('BACKUP_INTERVAL_MUST_BE_AT_LEAST_ONE_HOUR');
const invoke = (operation, filename) => {
  const result = spawnSync(process.execPath, ['/app/dist/ledger-tool.cjs', operation, filename], {
    env: process.env, encoding: 'utf8', timeout: 120_000, maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw new Error('ENCRYPTED_BACKUP_FAILED');
  return result.stdout.trim();
};
const backup = () => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${directory}/unified7-${stamp}.json`;
  const info = invoke('backup', filename);
  invoke('verify', filename);
  const cutoff = Date.now() - 28 * 24 * 60 * 60 * 1000;
  for (const entry of readdirSync(directory)) {
    if (!/^unified7-[0-9TZ-]+\.json$/.test(entry)) continue;
    const candidate = `${directory}/${entry}`;
    if (candidate !== filename && statSync(candidate).mtimeMs < cutoff) unlinkSync(candidate);
  }
  console.log(JSON.stringify({ event: 'encrypted_backup_verified', ...JSON.parse(info) }));
};

let stopped = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopped = true; });
while (!stopped) {
  try { backup(); }
  catch { console.error(JSON.stringify({ event: 'encrypted_backup_failed' })); }
  await new Promise(resolve => {
    const timer = setTimeout(resolve, interval);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stopped = true; clearTimeout(timer); resolve(); });
  });
}
