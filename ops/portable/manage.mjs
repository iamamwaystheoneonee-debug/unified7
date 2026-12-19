import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const root = fileURLToPath(new URL('.', import.meta.url));
const [action, archive] = process.argv.slice(2);
const args = ['compose', '--env-file', '.portable.env', '-f', 'compose.yaml'];
const terraformDir = new URL('terraform/', import.meta.url);
function run(...commands) {
  const result = spawnSync('docker', [...args, ...commands], { cwd: root, stdio: 'inherit', shell: false });
  if (result.error || result.status !== 0) throw new Error('Docker Compose command failed.');
}
try {
  switch (action) {
    case 'install':
      if (!existsSync(new URL('.portable.env', import.meta.url))) {
        const prompt = createInterface({ input: process.stdin, output: process.stdout });
        const adminEmail = (process.env.PORTABLE_ADMIN_EMAIL || await prompt.question('Owner administrator email: ')).trim().toLowerCase();
        prompt.close();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) throw new Error('A valid PORTABLE_ADMIN_EMAIL is required.');
        const trustKeyPair = generateKeyPairSync('ed25519');
        const trustPrivateKey = trustKeyPair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
        writeFileSync(new URL('.portable.env', import.meta.url),
          ['PORTABLE_DB_PASSWORD', 'PORTABLE_LEDGER_KEY', 'PORTABLE_SESSION_KEY']
            .map(name => name + '=' + randomBytes(32).toString('hex')).join('\n') + '\n' +
            `U7_TRUST_SIGNING_PRIVATE_KEY_BASE64=${Buffer.from(trustPrivateKey).toString('base64')}\n` +
            `PORTABLE_ADMIN_EMAIL=${adminEmail}\n` +
            `PORTABLE_UID=${process.getuid?.() ?? 1000}\nPORTABLE_GID=${process.getgid?.() ?? 1000}\n`,
          { flag: 'wx', mode: 0o600 });
      } else if (!/^PORTABLE_ADMIN_EMAIL=\S+@\S+\.\S+$/m.test(readFileSync(new URL('.portable.env', import.meta.url), 'utf8'))) {
        throw new Error('Add PORTABLE_ADMIN_EMAIL to ops/portable/.portable.env before installing.');
      }
      mkdirSync(new URL('archives', import.meta.url), { recursive: true });
      try { chmodSync(new URL('archives', import.meta.url), 0o700); } catch { /* Windows ACLs apply */ }
      run('build', 'app');
      run('up', '-d', '--wait', 'postgres');
      break;
    case 'init-synthetic':
      run('run', '--rm', '-e', 'PORTABLE_SYNTHETIC_INIT=yes', 'ledger', 'init-synthetic');
      break;
    case 'up':
    case 'update':
      if (action === 'update') run('build', '--pull', 'app');
      run('up', '-d', '--wait', 'postgres');
      run('exec', '-T', 'postgres', 'psql', '-X', '-w', '--single-transaction',
        '-v', 'ON_ERROR_STOP=1', '-U', 'unified7', '-d', 'unified7',
        '-f', '/docker-entrypoint-initdb.d/002-trust-mesh.sql');
      run('up', '-d', '--wait', 'app', 'backup');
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
      throw new Error('Usage: manage.mjs install|init-synthetic|up|update|status|gcp-plan|gcp-apply|backup|verify FILE|restore FILE');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
