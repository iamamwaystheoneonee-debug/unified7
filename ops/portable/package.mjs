import { mkdirSync, mkdtempSync, renameSync, rmSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const output = path.resolve(root, process.argv[2] || 'dist/unified7-portable.zip');
const relative = path.relative(root, output);
if (relative.startsWith('..') || path.isAbsolute(relative) || path.extname(relative) !== '.zip') throw new Error('PACKAGE_OUTPUT_MUST_STAY_INSIDE_REPOSITORY');
const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
if (status.status !== 0 || status.stdout.trim()) throw new Error('COMMIT_REVIEWED_CHANGES_BEFORE_PACKAGING');
mkdirSync(path.dirname(output), { recursive: true });
const paths = [
  'README.md', 'package.json', 'package-lock.json', 'server.ts', 'start.cjs', 'tsconfig.json',
  'vite.config.ts', 'index.html', 'firebase-applet-config.json', 'api/*.ts', 'server/*.ts', 'public',
  'src/*.ts', 'src/*.tsx', 'src/*.mjs', 'src/*.js', 'src/*.css', 'src/*.html',
  'ops/build-server.cjs', 'ops/build-server.test.cjs', 'ops/termux/termux-startup-config.cjs', 'ops/termux/termux-startup-config.test.cjs',
  'ops/termux/*.mjs', 'ops/termux/*.sh', 'ops/termux/wallet.js', 'ops/termux/wallet.html', 'ops/termux/package.json', 'ops/termux/package-lock.json', 'ops/termux/README.md',
  'migrations/*.sql', 'ops/agents/u7.mjs', 'ops/agents/u7.test.mjs',
  'config/BankRegistry.json', 'ops/portable',
  'ops/avery/enterprise-agents.json', 'ops/avery/enterprise-worker.mjs',
  'ops/avery/start-worker.ps1', 'ops/avery/start-worker.sh', 'ops/avery/supervise-worker.mjs', 'ops/avery/operational-handlers.mjs', 'ops/avery/retry-transient.mjs', 'ops/avery/postgres-worker-store.mjs', 'ops/avery/run-enterprise-worker.mjs',
  'ops/avery/run-scheduled-worker.mjs', 'ops/avery/enterprise-worker.test.mjs',
  'ops/windows',
  ':(exclude)**/.env*', ':(exclude)**/.portable.env', ':(exclude)**/archives/**',
  ':(exclude)**/*.tfvars', ':(exclude)**/*.tfstate*', ':(exclude)**/*.key', ':(exclude)**/*.pem',
  ':(exclude)**/*.db', ':(exclude)**/*.sqlite*', ':(exclude)**/backups/**',
];
// Validate the same Git pathspecs used by archive. Never ship database state or symlinks.
const listing = spawnSync('git', ['ls-files', '--stage', '-z', '--', ...paths], { cwd: root, encoding: 'utf8' });
if (listing.error || listing.status !== 0) throw new Error('PORTABLE_SOURCE_VALIDATION_FAILED');
const files = new Set();
for (const record of listing.stdout.split('\0').filter(Boolean)) {
  const name = record.slice(record.indexOf('\t') + 1);
  if (!/^100(644|755) /.test(record) || (name.startsWith('src/db/') && !name.endsWith('.ts'))) {
    throw new Error('PORTABLE_UNSAFE_SOURCE');
  }
  files.add(name);
}
for (const name of ['api/unified-assets-api.ts', 'src/db/ledger.ts', 'ops/agents/u7.mjs',
  'ops/build-server.cjs', 'ops/termux/termux-startup-config.cjs',
  'ops/termux/install.sh', 'ops/termux/runtime.mjs', 'ops/termux/wallet.js',
  'ops/termux/wallet.html', 'ops/windows/start.ps1', 'ops/portable/manage.sh']) {
  if (!files.has(name)) throw new Error('PORTABLE_REQUIRED_SOURCE_MISSING: ' + name);
}
const directory = realpathSync(path.dirname(output));
if (path.relative(realpathSync(root), directory).startsWith('..')) throw new Error('PACKAGE_DIRECTORY_OUTSIDE_REPOSITORY');
const temporary = mkdtempSync(path.join(directory, '.portable-build-'));
try {
  const candidate = path.join(temporary, 'bundle.zip');
  const result = spawnSync('git', ['archive', '--format=zip', '--prefix=unified7-portable/', '--output', candidate, 'HEAD', ...paths], {
    cwd: root, encoding: 'utf8', timeout: 120_000,
  });
  if (result.error || result.status !== 0) throw new Error('PORTABLE_ARCHIVE_CREATION_FAILED');
  renameSync(candidate, output);
} finally {
  rmSync(temporary, {recursive: true, force: true});
}
console.log(`Portable source archive created at ${relative}`);
