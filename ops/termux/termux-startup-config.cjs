const fs = require('node:fs');
const path = require('node:path');

function configuredOrDefault(env, key, invalidProductionDefault, safePath) {
  const current = String(env[key] || '').trim();
  if (!current || (invalidProductionDefault &&
      (current === invalidProductionDefault || (path.isAbsolute(current) && path.resolve(current) === invalidProductionDefault)))) {
    env[key] = safePath;
  }
}

function requireExistingFile(filePath, label, fileSystem = fs) {
  let stat;
  try {
    stat = fileSystem.lstatSync(filePath);
  } catch {
    throw new Error(`TERMUX_STARTUP_${label}_MISSING: expected existing file at ${filePath}; refusing to create replacement state.`);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0) {
    throw new Error(`TERMUX_STARTUP_${label}_INVALID: expected a nonempty, regular file at ${filePath}.`);
  }
}

function bindExistingTermuxCredentials(termuxHome, repoRoot, env, fileSystem = fs) {
  const configuredPath = String(env.SOVEREIGN_CREDENTIALS_FILE || '').trim();
  const primaryPath = path.join(termuxHome, 'projects', 'unified7', '.env');
  const repoEnvPath = path.join(repoRoot, '.env');
  const repoCredentialsPath = path.join(repoRoot, 'config', '.env.credentials');
  // An explicitly selected source is authoritative. Never search a backup or
  // silently substitute another source if an explicit file is inaccessible.
  const existingPath = configuredPath || [primaryPath, repoEnvPath, repoCredentialsPath]
    .find(filePath => fileSystem.existsSync(filePath));
  if (!existingPath) return { configured: false };
  const selected = path.resolve(repoRoot, existingPath);
  let stat;
  try { stat = fileSystem.lstatSync(selected); }
  catch { throw new Error('TERMUX_SECRET_CONFIG_FILE_INVALID: selected credentials file is unavailable.'); }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error('TERMUX_SECRET_CONFIG_FILE_INVALID: selected credentials path is not a regular file.');
  }
  env.SOVEREIGN_CREDENTIALS_FILE = selected;
  return { configured: true, source: selected };
}

function excludeTermuxDatabaseUrl(env = process.env) {
  delete env.DATABASE_URL;
  delete env.UNIFIED7_DATABASE_URL;
}

function nativeTermuxHome(executable = process.execPath, platform = process.platform) {
  const executablePath = path.resolve(executable);
  const binDirectory = path.dirname(executablePath);
  const usrDirectory = path.dirname(binDirectory);
  const filesDirectory = path.dirname(usrDirectory);
  const appDirectory = path.dirname(filesDirectory);
  if (platform !== 'android' || path.basename(executablePath) !== 'node' ||
      path.basename(binDirectory) !== 'bin' || path.basename(usrDirectory) !== 'usr' ||
      path.basename(filesDirectory) !== 'files' || path.basename(appDirectory) !== 'com.termux') return null;
  return path.resolve(usrDirectory, '..', 'home');
}

function isNativeTermuxRuntime(executable = process.execPath, platform = process.platform) {
  return nativeTermuxHome(executable, platform) !== null;
}

function configureTermuxRuntimePaths(env = process.env, repoRoot = __dirname, executable = process.execPath,
  platform = process.platform, fileSystem = fs) {
  const termuxHome = nativeTermuxHome(executable, platform);
  if (!termuxHome) return { configured: false };
  // Termux uses its app-private home. PRoot may start Node with HOME=/root,
  // which would otherwise split registration, PIN, and session lookup paths.
  env.HOME = termuxHome;
  const dataDirectory = path.join(termuxHome, '.unified7', 'data');
  const ownerLedger = path.join(repoRoot, 'src', 'db', 'database.json');
  const transactionalLedger = path.join(dataDirectory, 'ledger.sqlite');
  const interbankVault = path.join(repoRoot, 'sovereigns_interbank_vault.db');

  configuredOrDefault(env, 'SOVEREIGN_DB_FILE_PATH', path.resolve('/data/database.json'), ownerLedger);
  configuredOrDefault(env, 'LEDGER_DB_PATH', path.resolve('/data/ledger.sqlite'), transactionalLedger);
  configuredOrDefault(env, 'SOVEREIGNS_INTERBANK_VAULT_DB', 'sovereigns_interbank_vault.db', interbankVault);
  configuredOrDefault(env, 'ASSET_SYNC_SNAPSHOT_PATH', path.resolve('/data/unified7-asset-snapshots.enc'),
    path.join(dataDirectory, 'unified7-asset-snapshots.enc'));
  // DATABASE_URL may be copied from Render. Native UNIFIED7's account ledger
  // is the existing file ledger; keep the URI in its protected .env file but
  // never expose it to this process or unrelated local providers.
  excludeTermuxDatabaseUrl(env);

  for (const key of ['SOVEREIGN_DB_FILE_PATH', 'LEDGER_DB_PATH', 'SOVEREIGNS_INTERBANK_VAULT_DB', 'ASSET_SYNC_SNAPSHOT_PATH']) {
    env[key] = path.resolve(repoRoot, env[key]);
  }
  requireExistingFile(env.SOVEREIGN_DB_FILE_PATH, 'OWNER_LEDGER', fileSystem);
  requireExistingFile(env.LEDGER_DB_PATH, 'TRANSACTIONAL_LEDGER', fileSystem);
  requireExistingFile(env.SOVEREIGNS_INTERBANK_VAULT_DB, 'INTERBANK_VAULT', fileSystem);
  // Resolve the real original files before the bundled ledger is imported.
  env.SOVEREIGN_LEDGER_BACKEND = 'file';
  const bindHost = String(env.SOVEREIGN_BIND_HOST || '127.0.0.1').trim();
  if (!['127.0.0.1', 'localhost', '::1'].includes(bindHost)) {
    throw new Error('TERMUX_STARTUP_LOOPBACK_REQUIRED');
  }
  env.SOVEREIGN_BIND_HOST = bindHost;
  env.PAYOUT_QUEUE_WORKER_ENABLED = 'false';
  const distinctStores = new Set(['SOVEREIGN_DB_FILE_PATH', 'LEDGER_DB_PATH', 'SOVEREIGNS_INTERBANK_VAULT_DB']
    .map(key => fileSystem.realpathSync(env[key])));
  if (distinctStores.size !== 3) throw new Error('TERMUX_STARTUP_DISTINCT_LEDGER_PATHS_REQUIRED');
  const credentials = bindExistingTermuxCredentials(termuxHome, repoRoot, env, fileSystem);
  env.U7_NATIVE_FILE_RUNTIME_PREPARED = '1';

  return {
    configured: true,
    termuxHome,
    ownerLedger: env.SOVEREIGN_DB_FILE_PATH,
    transactionalLedger: env.LEDGER_DB_PATH,
    interbankVault: env.SOVEREIGNS_INTERBANK_VAULT_DB,
    snapshot: env.ASSET_SYNC_SNAPSHOT_PATH,
    credentialsConfigured: credentials.configured,
    credentialsSource: credentials.source
  };
}

// Load the one selected protected file before any ledger or session module import.
// Reuse dotenv parsing without logging values or mutating the source file.
function prepareTermuxStartup(env = process.env, repoRoot = __dirname, executable = process.execPath,
  platform = process.platform, fileSystem = fs, dotenv) {
  const home = nativeTermuxHome(executable, platform);
  if (!home) return { configured: false };
  delete env.U7_NATIVE_FILE_RUNTIME_PREPARED;
  env.HOME = home;
  const credentials = bindExistingTermuxCredentials(home, repoRoot, env, fileSystem);
  if (credentials.configured) {
    let settings;
    try { settings = (dotenv || require('dotenv')).parse(fileSystem.readFileSync(credentials.source)); }
    catch { throw new Error('CREDENTIAL_BOOTSTRAP_FAILED: existing protected configuration could not be loaded.'); }
    for (const [key, value] of Object.entries(settings)) {
      if (['DATABASE_URL', 'UNIFIED7_DATABASE_URL', 'SOVEREIGN_LEDGER_BACKEND', 'U7_NATIVE_FILE_RUNTIME_PREPARED'].includes(key)) continue;
      if (env[key] === undefined) env[key] = value;
    }
  }
  return configureTermuxRuntimePaths(env, repoRoot, executable, platform, fileSystem);
}

function preparedTermuxOwnerLedgerPath(env = process.env, executable = process.execPath,
  platform = process.platform, fileSystem = fs) {
  if (!isNativeTermuxRuntime(executable, platform)) return null;
  if (env.U7_NATIVE_FILE_RUNTIME_PREPARED !== '1' || env.SOVEREIGN_LEDGER_BACKEND !== 'file' ||
      !['127.0.0.1', 'localhost', '::1'].includes(env.SOVEREIGN_BIND_HOST)) {
    throw new Error('TERMUX_STARTUP_REQUIRED: start the existing native runtime with start.cjs.');
  }
  excludeTermuxDatabaseUrl(env);
  for (const [key, label] of [
    ['SOVEREIGN_DB_FILE_PATH', 'OWNER_LEDGER'],
    ['LEDGER_DB_PATH', 'TRANSACTIONAL_LEDGER'],
    ['SOVEREIGNS_INTERBANK_VAULT_DB', 'INTERBANK_VAULT']
  ]) {
    if (!env[key] || !path.isAbsolute(env[key])) throw new Error('TERMUX_STARTUP_' + label + '_PATH_REQUIRED');
    requireExistingFile(env[key], label, fileSystem);
  }
  const stores = new Set(['SOVEREIGN_DB_FILE_PATH', 'LEDGER_DB_PATH', 'SOVEREIGNS_INTERBANK_VAULT_DB']
    .map(key => fileSystem.realpathSync(env[key])));
  if (stores.size !== 3) throw new Error('TERMUX_STARTUP_DISTINCT_LEDGER_PATHS_REQUIRED');
  return env.SOVEREIGN_DB_FILE_PATH;
}

// The normal Linux/hosted dotenv behavior remains unchanged. Native startup
// already loaded its selected file; repeating dotenv would reintroduce hosted URLs.
function loadServerRuntimeConfiguration(env = process.env, repoRoot = process.cwd(),
  executable = process.execPath, platform = process.platform, fileSystem = fs, dotenv = require('dotenv')) {
  if (isNativeTermuxRuntime(executable, platform)) {
    preparedTermuxOwnerLedgerPath(env, executable, platform, fileSystem);
    return { credentialFile: String(env.SOVEREIGN_CREDENTIALS_FILE || '').trim() || null };
  }
  dotenv.config({ processEnv: env });
  const credentialFile = String(env.SOVEREIGN_CREDENTIALS_FILE || path.join(repoRoot, 'config', '.env.credentials')).trim();
  if (!credentialFile || !fileSystem.existsSync(credentialFile)) return { credentialFile: null };
  dotenv.config({ path: credentialFile, override: false, processEnv: env });
  return { credentialFile };
}

module.exports = { isNativeTermuxRuntime, configureTermuxRuntimePaths, prepareTermuxStartup,
  preparedTermuxOwnerLedgerPath, loadServerRuntimeConfiguration, excludeTermuxDatabaseUrl };
