import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const output = path.resolve(root, process.argv[2] || 'dist/unified7-portable.zip');
const relative = path.relative(root, output);
if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('PACKAGE_OUTPUT_MUST_STAY_INSIDE_REPOSITORY');
const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
if (status.status !== 0 || status.stdout.trim()) throw new Error('COMMIT_REVIEWED_CHANGES_BEFORE_PACKAGING');
mkdirSync(path.dirname(output), { recursive: true });
const paths = [
  'README.md', 'package.json', 'package-lock.json', 'server.ts', 'start.cjs', 'tsconfig.json',
  'vite.config.ts', 'index.html', 'firebase-applet-config.json', 'src', 'server', 'public',
  'config/BankRegistry.json', 'ops/portable',
  'ops/avery/enterprise-agents.json', 'ops/avery/enterprise-worker.mjs',
  'ops/avery/start-worker.ps1', 'ops/avery/start-worker.sh', 'ops/avery/supervise-worker.mjs', 'ops/avery/operational-handlers.mjs', 'ops/avery/retry-transient.mjs', 'ops/avery/postgres-worker-store.mjs', 'ops/avery/run-enterprise-worker.mjs',
  'ops/avery/run-scheduled-worker.mjs', 'ops/avery/enterprise-worker.test.mjs',
  'ops/windows',
];
const result = spawnSync('git', ['archive', '--format=zip', '--prefix=unified7-portable/', '--output', output, 'HEAD', ...paths], {
  cwd: root, encoding: 'utf8', timeout: 120_000,
});
if (result.error || result.status !== 0) throw new Error('PORTABLE_ARCHIVE_CREATION_FAILED');
const listing = spawnSync('git', ['archive','--format=tar','HEAD',...paths], {cwd:root,stdio:['ignore','ignore','pipe'],timeout:120000});
if (listing.error || listing.status !== 0) throw new Error('PORTABLE_SOURCE_VALIDATION_FAILED');
console.log(`Portable source archive created at ${relative}`);
