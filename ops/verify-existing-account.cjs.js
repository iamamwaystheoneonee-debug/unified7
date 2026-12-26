// Read the existing encrypted snapshot only. Never import the bootstrapping ledger singleton.
import { spawnSync } from 'node:child_process';
import { classifyPostgresFailure, PostgresLedger, postgresPsqlEnvironment } from '../src/db/postgres-ledger.js';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

export function verifyExistingAccount(env, read) {
  const email = env.UNIFIED7_EXISTING_ACCOUNT_EMAIL?.trim().toLowerCase();
  const id = env.UNIFIED7_EXISTING_ACCOUNT_ID?.trim();
  if (!email || env.SOVEREIGN_LEDGER_BACKEND !== 'postgres' ||
      !env.DATABASE_URL?.trim() || env.DISABLE_DEFAULT_OWNER_BOOTSTRAP !== 'true' ||
      env.UNIFIED7_PUBLIC_RECOVERY !== 'false' ||
      Object.keys(env).some(k => k.startsWith('BOOTSTRAP_ADMIN_') && env[k])) {
    throw new Error('ACCOUNT_CONFIGURATION_REQUIRED');
  }
  const state = JSON.parse(read());
  if (!['users','wallets','transactions','auditLogs','yieldDestinations'].every(k => Array.isArray(state?.[k]))) {
    throw new Error('INVALID_LEDGER');
  }
  const matches = state.users.filter(u => u?.email?.trim().toLowerCase() === email);
  const user = matches[0];
  if (matches.length !== 1 || (id && user.id !== id) || user.email?.trim().toLowerCase() !== email ||
      ![user.salt,user.passwordHash].every(value => typeof value === 'string' && value.trim())) {
    const reason = matches.length === 0 ? 'EMAIL_NOT_FOUND'
      : matches.length > 1 ? 'EMAIL_DUPLICATE'
      : id && user.id !== id ? 'ID_MISMATCH'
      : typeof user.salt !== 'string' || !user.salt.trim() ? 'SALT_MISSING'
      : typeof user.passwordHash !== 'string' || !user.passwordHash.trim() ? 'PASSWORD_HASH_MISSING'
      : 'EMAIL_MISMATCH';
    stage('EXISTING_ACCOUNT_BINDING', reason);
    throw new Error('ACCOUNT_MISMATCH');
  }
}

function stage(name, result) {
  console.error(`[ACCOUNT_DIAGNOSTIC] stage=${name} result=${result}`);
}

function runPsql(env, sql) {
  const databaseUrl = env.DATABASE_URL?.trim();
  const connectionEnvironment = postgresPsqlEnvironment(databaseUrl, env);
  connectionEnvironment.PGCONNECT_TIMEOUT = '5';
  connectionEnvironment.PGOPTIONS = [connectionEnvironment.PGOPTIONS, '-c statement_timeout=8000'].filter(Boolean).join(' ');
  const result = spawnSync('psql', ['-XqAt', '-w', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate', '-c', sql], {
    encoding: 'utf8',
    timeout: 10000,
    maxBuffer: 2 * 1024 * 1024,
    env: connectionEnvironment,
  });
  // Capture the direct child exit status before any classification or caller error path.
  const exitCode = result.status;
  const processCode = result.error && typeof result.error.code === 'string' ? result.error.code : undefined;
  if (result.error || exitCode !== 0) {
    return { ok: false, reason: classifyPostgresFailure(processCode, String(result.stderr || ''), exitCode), output: '' };
  }
  return { ok: true, reason: '', output: String(result.stdout || '').trim() };
}

const DNS_PROBE = "require('node:dns').lookup(process.argv[1], { all: true }, (error, addresses) => process.exit(error || !addresses.length ? 1 : 0))";
const TCP_PROBE = "const n=require('node:net'),s=n.connect({host:process.argv[1],port:Number(process.argv[2])}),t=setTimeout(()=>{s.destroy();process.exit(2)},5000);s.once('connect',()=>{clearTimeout(t);s.end();process.exit(0)});s.once('error',()=>process.exit(1))";
const TLS_PROBE = "const n=require('node:net'),t=require('node:tls'),h=process.argv[1],p=Number(process.argv[2]),s=n.connect({host:h,port:p});let done=false;const finish=c=>{if(done)return;done=true;clearTimeout(timer);s.destroy();process.exit(c)};const timer=setTimeout(()=>finish(2),7000);s.once('connect',()=>s.write(Buffer.from([0,0,0,8,4,210,22,47])));s.once('data',d=>{if(d[0]!==83)return finish(3);s.removeAllListeners('data');const secure=t.connect({socket:s,servername:h,rejectUnauthorized:true});secure.once('secureConnect',()=>finish(0));secure.once('error',()=>finish(4))});s.once('error',()=>finish(1))";

function networkProbe(script, args) {
  const result = spawnSync(process.execPath, ['-e', script, ...args], {
    encoding: 'utf8',
    timeout: 9000,
    env: { PATH: process.env.PATH || '' },
  });
  const exitCode = result.status;
  return !result.error && exitCode === 0;
}

function diagnosePostgres(env) {
  const version = spawnSync('psql', ['--version'], {
    encoding: 'utf8', timeout: 3000, env: { PATH: process.env.PATH || '' },
  });
  const versionExit = version.status;
  if (version.error || versionExit !== 0) {
    stage('PSQL_AVAILABLE', 'POSTGRES_LEDGER_CLIENT_UNAVAILABLE');
    return 'POSTGRES_LEDGER_CLIENT_UNAVAILABLE';
  }
  stage('PSQL_AVAILABLE', 'PASS');

  const databaseUrl = String(env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    stage('DATABASE_URL_PRESENT', 'FAIL');
    return 'DATABASE_URL_REQUIRED';
  }
  stage('DATABASE_URL_PRESENT', 'PASS');

  let parsed;
  try {
    parsed = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname) throw new Error();
  } catch {
    stage('DATABASE_URL_FORMAT', 'FAIL');
    return 'POSTGRES_LEDGER_CONNECTION_CONFIG_INVALID';
  }
  stage('DATABASE_URL_FORMAT', 'PASS');

  const hasCompleteExplicitLibpqCredentials = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD']
    .every(name => Boolean(env[name]?.trim()));
  const connectionEnvironment = postgresPsqlEnvironment(databaseUrl, env);
  stage('POSTGRES_CONFIG_SOURCE', hasCompleteExplicitLibpqCredentials ? 'EXPLICIT_LIBPQ' : 'DATABASE_URL');

  // Probe the same effective endpoint that runPsql will use. A stale direct URL
  // must not cause diagnostics to probe a different host from the validated PG* binding.
  const host = connectionEnvironment.PGHOST || parsed.hostname;
  const port = connectionEnvironment.PGPORT || parsed.port || '5432';
  if (!networkProbe(DNS_PROBE, [host])) {
    stage('DNS_RESOLUTION', 'POSTGRES_LEDGER_DNS_FAILED');
    return 'POSTGRES_LEDGER_DNS_FAILED';
  }
  stage('DNS_RESOLUTION', 'PASS');
  if (!networkProbe(TCP_PROBE, [host, port])) {
    stage('TCP_CONNECTIVITY', 'POSTGRES_LEDGER_CONNECTIVITY_FAILED');
    return 'POSTGRES_LEDGER_CONNECTIVITY_FAILED';
  }
  stage('TCP_CONNECTIVITY', 'PASS');
  if (!networkProbe(TLS_PROBE, [host, port])) {
    stage('TLS_NEGOTIATION', 'POSTGRES_LEDGER_TLS_FAILED');
    return 'POSTGRES_LEDGER_TLS_FAILED';
  }
  stage('TLS_NEGOTIATION', 'PASS');

  const encryptionKey = String(env.SOVEREIGN_DB_ENCRYPTION_KEY || env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  if (encryptionKey.length < 32) {
    stage('LEDGER_ENCRYPTION_KEY', 'POSTGRES_LEDGER_ENCRYPTION_KEY_REQUIRED');
    return 'POSTGRES_LEDGER_ENCRYPTION_KEY_REQUIRED';
  }
  stage('LEDGER_ENCRYPTION_KEY', 'PASS');

  const ping = runPsql(env, 'SELECT 1;');
  if (!ping.ok) {
    const authFailure = ping.reason === 'POSTGRES_LEDGER_AUTH_FAILED';
    stage(authFailure ? 'AUTHENTICATION' : 'SELECT_1', ping.reason);
    return ping.reason;
  }
  stage('AUTHENTICATION', 'PASS');
  if (ping.output !== '1') {
    stage('SELECT_1', 'POSTGRES_LEDGER_SELECT_FAILED');
    return 'POSTGRES_LEDGER_SELECT_FAILED';
  }
  stage('SELECT_1', 'PASS');

  const schema = runPsql(env, "SELECT CASE WHEN to_regclass('unified7_ledger') IS NULL THEN 'MISSING' ELSE 'VISIBLE' END;");
  if (!schema.ok) {
    stage('SCHEMA_VISIBILITY', schema.reason);
    return schema.reason;
  }
  if (schema.output !== 'VISIBLE') {
    stage('SCHEMA_VISIBILITY', 'POSTGRES_LEDGER_SCHEMA_INCOMPATIBLE');
    return 'POSTGRES_LEDGER_SCHEMA_INCOMPATIBLE';
  }
  stage('SCHEMA_VISIBILITY', 'PASS');

  const permissions = runPsql(env, "SELECT CASE WHEN has_table_privilege(current_user, to_regclass('unified7_ledger'), 'SELECT') THEN 'ALLOWED' ELSE 'DENIED' END;");
  if (!permissions.ok) {
    stage('LEDGER_TABLE_PERMISSION', permissions.reason);
    return permissions.reason;
  }
  if (permissions.output !== 'ALLOWED') {
    stage('LEDGER_TABLE_PERMISSION', 'POSTGRES_LEDGER_READ_PERMISSION_DENIED');
    return 'POSTGRES_LEDGER_READ_PERMISSION_DENIED';
  }
  stage('LEDGER_TABLE_PERMISSION', 'PASS');

  const exactRead = runPsql(env, 'SELECT revision || \':\' || ciphertext FROM unified7_ledger WHERE singleton;');
  if (!exactRead.ok) {
    stage('EXACT_LEDGER_READ', exactRead.reason);
    return exactRead.reason;
  }
  const match = /^([1-9]\d*):([A-Za-z0-9+/=]+)$/.exec(exactRead.output);
  if (!match) {
    stage('EXACT_LEDGER_READ', 'POSTGRES_LEDGER_RESTORE_REQUIRED');
    return 'POSTGRES_LEDGER_RESTORE_REQUIRED';
  }
  stage('EXACT_LEDGER_READ', 'PASS');

  const plaintext = EncryptedStorage.decrypt(match[2], encryptionKey);
  if (plaintext === null) {
    stage('LEDGER_DECRYPTION', 'POSTGRES_LEDGER_DECRYPTION_FAILED');
    return 'POSTGRES_LEDGER_DECRYPTION_FAILED';
  }
  stage('LEDGER_DECRYPTION', 'PASS');
  try {
    verifyExistingAccount(env, () => plaintext);
  } catch (error) {
    const reason = error instanceof Error && /^[A-Z][A-Z0-9_]{0,79}$/.test(error.message)
      ? error.message : 'UNCLASSIFIED';
    stage('EXISTING_ACCOUNT_BINDING', reason);
    return reason;
  }
  stage('EXISTING_ACCOUNT_BINDING', 'PASS');
  return '';
}

export function checkRuntime() {
  try {
    verifyExistingAccount(process.env, () => new PostgresLedger().read());
  } catch (error) {
    let reason = error instanceof Error && /^[A-Z][A-Z0-9_]{0,79}$/.test(error.message)
      ? error.message : 'UNCLASSIFIED';
    if (reason.startsWith('POSTGRES_LEDGER_')) {
      const diagnosticReason = diagnosePostgres(process.env);
      if (diagnosticReason) reason = diagnosticReason;
    }
    // Only fixed stages and reason codes are emitted; never log URLs, stderr, account fields, or ledger data.
    console.error(`Account startup blocked (reason=${reason}).`);
    process.exitCode = 1;
  }
}
