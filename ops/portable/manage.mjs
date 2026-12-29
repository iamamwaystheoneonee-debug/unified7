import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const root = fileURLToPath(new URL('.', import.meta.url));
const [action, archive] = process.argv.slice(2);
const args = ['compose', '--env-file', '.portable.env', '-f', 'compose.yaml'];
const terraformDir = new URL('terraform/', import.meta.url);
const envPath = new URL('.portable.env', import.meta.url);
const requiredSecrets = ['PORTABLE_DB_PASSWORD', 'PORTABLE_LEDGER_KEY', 'PORTABLE_SESSION_KEY', 'U7_TRUST_SIGNING_PRIVATE_KEY_BASE64'];
function run(...commands) {
  const result = spawnSync('docker', [...args, ...commands], { cwd: root, stdio: 'inherit', shell: false });
  if (result.error || result.status !== 0) throw new Error('Docker Compose command failed.');
}
function checkRuntime() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) throw new Error('Node.js 22 or newer is required.');
  const docker = spawnSync('docker', ['--version'], { stdio: 'ignore', shell: false });
  if (docker.error || docker.status !== 0) throw new Error('Docker is required. Install Docker Engine or Docker Desktop, then retry.');
  const compose = spawnSync('docker', ['compose', 'version'], { stdio: 'ignore', shell: false });
  if (compose.error || compose.status !== 0) throw new Error('Docker Compose v2 is required. Enable it in Docker Desktop or install the Compose plugin.');
  const daemon = spawnSync('docker', ['info'], { stdio: 'ignore', shell: false });
  if (daemon.error || daemon.status !== 0) throw new Error('Docker is installed but its engine is not running or accessible. Start Docker and retry.');
}
function assertNoOrphanedLedgerVolume() {
  const project = process.env.COMPOSE_PROJECT_NAME || 'unified7-portable';
  const result = spawnSync('docker', [
    'volume', 'ls',
    '--filter', `label=com.docker.compose.project=${project}`,
    '--filter', 'label=com.docker.compose.volume=ledger_db',
    '--format', '{{.Name}}',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: false });
  if (result.error || result.status !== 0) throw new Error('Could not verify whether an existing portable PostgreSQL volume needs its original configuration.');
  if (result.stdout.trim()) {
    throw new Error('An existing portable PostgreSQL volume was found but ops/portable/.portable.env is missing. Restore the original protected configuration before continuing; no new secrets were generated.');
  }
}
async function configureSecrets() {
  if (!existsSync(envPath)) {
    assertNoOrphanedLedgerVolume();
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const adminEmail = (process.env.PORTABLE_ADMIN_EMAIL || await prompt.question('Owner administrator email: ')).trim().toLowerCase();
    prompt.close();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) throw new Error('A valid PORTABLE_ADMIN_EMAIL is required.');
    const trustKeyPair = generateKeyPairSync('ed25519');
    const trustPrivateKey = trustKeyPair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    writeFileSync(envPath,
      [...requiredSecrets.slice(0, 3).map(name => name + '=' + randomBytes(32).toString('hex')),
        `U7_TRUST_SIGNING_PRIVATE_KEY_BASE64=${Buffer.from(trustPrivateKey).toString('base64')}`,
        `PORTABLE_ADMIN_EMAIL=${adminEmail}`,
        `PORTABLE_UID=${process.getuid?.() ?? 1000}`,
        `PORTABLE_GID=${process.getgid?.() ?? 1000}`,
      ].join('\n') + '\n',
      { flag: 'wx', mode: 0o600 });
  }
  const config = readFileSync(envPath, 'utf8');
  for (const name of requiredSecrets) {
    if (!new RegExp(`^${name}=[^\\r\\n]+$`, 'm').test(config)) {
      throw new Error(`Configuration is incomplete: ${name} is missing or empty in ops/portable/.portable.env. Restore the file from a protected backup; the installer will not replace existing secrets.`);
    }
  }
  if (!/^PORTABLE_ADMIN_EMAIL=[^\s@]+@[^\s@]+\.[^\s@]+$/m.test(config)) throw new Error('A valid PORTABLE_ADMIN_EMAIL is required in ops/portable/.portable.env.');
  if (process.platform === 'win32') {
    const user = process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}` : process.env.USERNAME;
    if (!user) throw new Error('Could not determine the current Windows user to secure .portable.env.');
    const acl = spawnSync('icacls', [
      fileURLToPath(envPath), '/inheritance:r', '/grant:r',
      `${user}:(F)`, '*S-1-5-18:(F)', '*S-1-5-32-544:(F)',
    ], { stdio: 'ignore', shell: false });
    if (acl.error || acl.status !== 0) throw new Error('Could not restrict permissions on ops/portable/.portable.env.');
  } else {
    try { chmodSync(envPath, 0o600); } catch { throw new Error('Could not restrict permissions on ops/portable/.portable.env.'); }
  }
}
function portFromConfig() {
  const config = readFileSync(envPath, 'utf8');
  const configured = config.split(/\r?\n/).filter(line => /^\s*(?:export\s+)?PORTABLE_PORT\s*=/.test(line));
  if (configured.length > 1 || (configured.length && !/^PORTABLE_PORT=\d+$/.test(configured[0]))) {
    throw new Error('Use one PORTABLE_PORT=<number> line in .portable.env.');
  }
  const value = process.env.PORTABLE_PORT || configured[0]?.split('=')[1] || '10000';
  if (!/^\d+$/.test(value)) throw new Error('PORTABLE_PORT must be a valid TCP port.');
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORTABLE_PORT must be a valid TCP port.');
  return port;
}
async function waitForApp() {
  const url = `http://127.0.0.1:${portFromConfig()}/api/health`;
  let lastError;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000) });
      if (response.ok && (await response.json()).status === 'ok') return;
      lastError = new Error(`Health endpoint returned HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error(`Application did not become healthy at ${url}. Check 'manage.sh status' and container logs. ${lastError?.message ?? ''}`);
}
async function deploy(action) {
  checkRuntime();
  await configureSecrets();
  portFromConfig();
  mkdirSync(new URL('archives', import.meta.url), { recursive: true });
  try { chmodSync(new URL('archives', import.meta.url), 0o700); } catch { /* Windows ACLs apply */ }
  if (action === 'update') run('build', '--pull', 'app');
  else if (action === 'install' || action === 'repair') run('build', 'app');
  run('up', '-d', '--wait', 'postgres');
  run('exec', '-T', 'postgres', 'psql', '-X', '-w', '--single-transaction',
    '-v', 'ON_ERROR_STOP=1', '-U', 'unified7', '-d', 'unified7',
    '-f', '/docker-entrypoint-initdb.d/002-trust-mesh.sql');
  run('up', '-d', '--wait', 'app', 'backup');
  await waitForApp();
}
try {
  switch (action) {
    case 'install':
    case 'repair':
      await deploy(action);
      break;
    case 'init-synthetic':
      run('run', '--rm', '-e', 'PORTABLE_SYNTHETIC_INIT=yes', 'ledger', 'init-synthetic');
      break;
    case 'up':
    case 'update':
      await deploy(action);
      break;
    case 'status':
      run('ps');
      break;
    case 'gcp-plan':
    case 'gcp-apply': {
      const operation = action === 'gcp-plan' ? 'plan' : 'apply';
      if (operation === 'apply') {
        if (process.env.PORTABLE_ALLOW_CLOUD_APPLY !== 'yes') throw new Error('Set PORTABLE_ALLOW_CLOUD_APPLY=yes only after approving the GCP plan and expected costs.');
        const prompt = createInterface({ input: process.stdin, output: process.stdout });
        const confirmation = await prompt.question('Type the GCP project ID to provision billable resources: ');
        prompt.close();
        const config = readFileSync(new URL('portable.tfvars', terraformDir), 'utf8');
        const configuredProject = config.match(/^\s*project_id\s*=\s*"([^"]+)"/m)?.[1];
        if (!configuredProject || configuredProject !== confirmation) throw new Error('Project ID confirmation did not match portable.tfvars.');
      }
      const call = (terraformArgs) => {
        const result = spawnSync('terraform', [`-chdir=${fileURLToPath(terraformDir)}`, ...terraformArgs], { stdio: 'inherit', shell: false });
        if (result.error || result.status !== 0) throw new Error('Terraform command failed.');
      };
      call(['init', '-input=false']);
      call([operation, '-input=false', '-var-file=portable.tfvars']);
      break;
    }
    case 'backup':
    case 'verify':
    case 'restore': {
      const name = archive || (action === 'backup' ? new Date().toISOString().replace(/[:.]/g, '-') + '.json' : '');
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/.test(name)) throw new Error('Provide an archive filename in ops/portable/archives.');
      const user = process.platform === 'linux' && process.getuid ? ['--user', process.getuid() + ':' + process.getgid()] : [];
      run('run', '--rm', ...user, 'ledger', action, '/archives/' + name);
      break;
    }
    default:
      throw new Error('Usage: manage.mjs install|init-synthetic|up|update|repair|status|gcp-plan|gcp-apply|backup|verify FILE|restore FILE');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
