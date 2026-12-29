const fs = require('node:fs');
const path = require('node:path');

function configuredOrDefault(env, key, invalidProductionDefault, safePath, repoRoot, fileSystem) {
  const current = String(env[key] || '').trim();
  if (!current) { env[key] = safePath; return; }
  const isKnownDefault = invalidProductionDefault &&
      (current === invalidProductionDefault || (path.isAbsolute(current) && path.resolve(current) === invalidProductionDefault));
  if (!isKnownDefault) return;
  // Even a normally hosted default is authoritative if explicitly selected
  // and present. A missing copied default may map to the original native path;
  // inaccessible or malformed existing state is not grounds for substitution.
  try { fileSystem.lstatSync(path.resolve(repoRoot, current)); }
  catch (error) {
    if (error?.code !== 'ENOENT') throw new Error('TERMUX_STARTUP_CONFIGURED_PATH_UNAVAILABLE');
    env[key] = safePath;
  }
}

function requireExistingFile(filePath, label, fileSystem = fs) {
  let stat;
  try {
    stat = fileSystem.lstatSync(filePath, { bigint: true });
  } catch {
    throw new Error(`TERMUX_STARTUP_${label}_MISSING: expected existing file; refusing to create replacement state.`);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0n) {
    throw new Error(`TERMUX_STARTUP_${label}_INVALID: expected a nonempty, regular file.`);
  }
  return stat;
}

// Existing ledger identity is checked both by resolved pathname and inode.
function fileIdentity(filePath, stat, fileSystem) {
  return { canonical: fileSystem.realpathSync(filePath), inode: `${stat.dev}:${stat.ino}`, stat };
}
function collide(a, b) {
  return a.canonical === b.canonical || Boolean(a.inode && b.inode && a.inode === b.inode);
}
function snapshotIdentity(filePath, fileSystem) {
  const invalid = () => new Error('TERMUX_STARTUP_SNAPSHOT_INVALID: expected a regular file or a valid new output path.');
  function lstatOrMissing(candidate) {
    try { return fileSystem.lstatSync(candidate, { bigint: true }); }
    catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw invalid();
    }
  }
  const stat = lstatOrMissing(filePath);
  if (stat) {
    if (!stat.isFile() || stat.isSymbolicLink()) throw invalid();
    return fileIdentity(filePath, stat, fileSystem);
  }
  // Resolve the nearest existing parent, including directory aliases. Never
  // create missing directories merely to validate an output path.
  const suffix = [path.basename(filePath)];
  let parent = path.dirname(filePath);
  for (;;) {
    const ancestor = lstatOrMissing(parent);
    if (ancestor) {
      let canonical;
      try {
        if (!fileSystem.statSync(parent).isDirectory()) throw invalid();
        canonical = fileSystem.realpathSync(parent);
      } catch { throw invalid(); }
      return { canonical: path.join(canonical, ...suffix), inode: null };
    }
    const next = path.dirname(parent);
    if (next === parent) throw invalid();
    suffix.unshift(path.basename(parent));
    parent = next;
  }
}
function readExistingRegularFile(filePath, fileSystem = fs) {
  const same = (a,b) => a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
  const before = requireExistingFile(filePath, 'PROTECTED_FILE', fileSystem);
  const fd = fileSystem.openSync(filePath, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const opened = fileSystem.fstatSync(fd, { bigint: true });
    if (!opened.isFile() || !same(before, opened)) throw new Error('TERMUX_STARTUP_PROTECTED_FILE_CHANGED');
    const bytes = fileSystem.readFileSync(fd);
    const after = fileSystem.lstatSync(filePath, { bigint: true });
    if (!same(opened, fileSystem.fstatSync(fd, { bigint: true })) || !same(opened, after) || BigInt(bytes.length) !== opened.size) {
      throw new Error('TERMUX_STARTUP_PROTECTED_FILE_CHANGED');
    }
    return bytes;
  } finally { fileSystem.closeSync(fd); }
}
function validateNativeStorePaths(env, fileSystem) {
  const stores = [];
  for (const [key, label] of [
    ['SOVEREIGN_DB_FILE_PATH', 'OWNER_LEDGER'],
    ['LEDGER_DB_PATH', 'TRANSACTIONAL_LEDGER'],
    ['SOVEREIGNS_INTERBANK_VAULT_DB', 'INTERBANK_VAULT']
  ]) {
    if (!env[key] || !path.isAbsolute(env[key])) throw new Error('TERMUX_STARTUP_' + label + '_PATH_REQUIRED');
    const stat = requireExistingFile(env[key], label, fileSystem);
    const store = fileIdentity(env[key], stat, fileSystem);
    if (stores.some(existing => collide(existing, store))) throw new Error('TERMUX_STARTUP_DISTINCT_LEDGER_PATHS_REQUIRED');
    stores.push(store);
  }
  const protectedPaths = [env.SOVEREIGN_CREDENTIALS_FILE, path.join(path.dirname(env.SOVEREIGN_DB_FILE_PATH), 'bootstrap.lock')];
  for (const key of ['LEDGER_DB_PATH', 'SOVEREIGNS_INTERBANK_VAULT_DB']) {
    for (const suffix of ['-wal', '-shm', '-journal']) protectedPaths.push(env[key] + suffix);
  }
  // sql.js imports only the main database image. A nonempty SQLite WAL or
  // rollback journal may contain state absent from that image. Never overwrite
  // or checkpoint it automatically; refuse native startup until reconciled.
  for (const suffix of ['-wal', '-journal']) {
    let journal;
    try { journal = fileSystem.lstatSync(env.LEDGER_DB_PATH + suffix, { bigint: true }); }
    catch (error) { if (error?.code !== 'ENOENT') throw new Error('TERMUX_TRANSACTIONAL_LEDGER_JOURNAL_UNAVAILABLE'); }
    if (journal && (!journal.isFile() || journal.isSymbolicLink() || journal.size > 0n)) {
      throw new Error('TERMUX_TRANSACTIONAL_LEDGER_JOURNAL_RECOVERY_REQUIRED');
    }
  }
  for (const name of protectedPaths.filter(Boolean)) stores.push(snapshotIdentity(name, fileSystem));
  const snapshotPath = env.ASSET_SYNC_SNAPSHOT_PATH;
  if (!snapshotPath || !path.isAbsolute(snapshotPath)) throw new Error('TERMUX_STARTUP_SNAPSHOT_INVALID: absolute path required.');
  const snapshot = snapshotIdentity(snapshotPath, fileSystem);
  if (stores.some(store => collide(store, snapshot))) throw new Error('TERMUX_STARTUP_SNAPSHOT_STORE_COLLISION');
  if (snapshot.stat) {
    // Recognize the original encrypted envelope without decrypting or logging it.
    try {
      if (snapshot.stat.nlink !== 1n || snapshot.stat.size > 64n * 1024n * 1024n) throw new Error();
      const record = JSON.parse(readExistingRegularFile(snapshotPath, fileSystem).toString('utf8'));
      const hex = (v,n) => typeof v === 'string' && v.length === n * 2 && /^[a-f0-9]+$/i.test(v);
      const b64 = v => typeof v === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(v) &&
        Buffer.from(v,'base64').toString('base64') === v && Buffer.from(v,'base64').length > 0;
      if (record.version !== 1 || record.algorithm !== 'aes-256-gcm' || !hex(record.salt,16) ||
          !hex(record.iv,12) || !hex(record.tag,16) || !b64(record.ciphertext)) throw new Error();
    } catch { throw new Error('TERMUX_STARTUP_SNAPSHOT_INVALID: existing file is not a recognized protected snapshot.'); }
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
  // Native snapshot storage is file-only. Do not inherit a hosted D1 endpoint.
  delete env.ASSET_SYNC_REMOTE_URL;
  delete env.ASSET_SYNC_REMOTE_TOKEN;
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
  delete env.U7_NATIVE_FILE_RUNTIME_PREPARED;
  // Termux uses its app-private home. PRoot may start Node with HOME=/root,
  // which would otherwise split registration, PIN, and session lookup paths.
  env.HOME = termuxHome;
  const dataDirectory = path.join(termuxHome, '.unified7', 'data');
  const ownerLedger = path.join(repoRoot, 'src', 'db', 'database.json');
  const transactionalLedger = path.join(dataDirectory, 'ledger.sqlite');
  const interbankVault = path.join(repoRoot, 'sovereigns_interbank_vault.db');

  configuredOrDefault(env, 'SOVEREIGN_DB_FILE_PATH', path.resolve('/data/database.json'), ownerLedger, repoRoot, fileSystem);
  configuredOrDefault(env, 'LEDGER_DB_PATH', path.resolve('/data/ledger.sqlite'), transactionalLedger, repoRoot, fileSystem);
  configuredOrDefault(env, 'SOVEREIGNS_INTERBANK_VAULT_DB', 'sovereigns_interbank_vault.db', interbankVault, repoRoot, fileSystem);
  configuredOrDefault(env, 'ASSET_SYNC_SNAPSHOT_PATH', path.resolve('/data/unified7-asset-snapshots.enc'),
    path.join(dataDirectory, 'unified7-asset-snapshots.enc'), repoRoot, fileSystem);
  // DATABASE_URL may be copied from Render. Native UNIFIED7's account ledger
  // is the existing file ledger; keep the URI in its protected .env file but
  // never expose it to this process or unrelated local providers.
  excludeTermuxDatabaseUrl(env);

  for (const key of ['SOVEREIGN_DB_FILE_PATH', 'LEDGER_DB_PATH', 'SOVEREIGNS_INTERBANK_VAULT_DB', 'ASSET_SYNC_SNAPSHOT_PATH']) {
    env[key] = path.resolve(repoRoot, env[key]);
  }
  // Resolve the real original files before the bundled ledger is imported.
  env.SOVEREIGN_LEDGER_BACKEND = 'file';
  const bindHost = String(env.SOVEREIGN_BIND_HOST || '127.0.0.1').trim();
  if (!['127.0.0.1', 'localhost', '::1'].includes(bindHost)) {
    throw new Error('TERMUX_STARTUP_LOOPBACK_REQUIRED');
  }
  env.SOVEREIGN_BIND_HOST = bindHost;
  env.PAYOUT_QUEUE_WORKER_ENABLED = 'false';
  const credentials = bindExistingTermuxCredentials(termuxHome, repoRoot, env, fileSystem);
  validateNativeStorePaths(env, fileSystem);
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
    try { settings = (dotenv || require('dotenv')).parse(readExistingRegularFile(credentials.source, fileSystem)); }
    catch { throw new Error('CREDENTIAL_BOOTSTRAP_FAILED: existing protected configuration could not be loaded.'); }
    for (const [key, value] of Object.entries(settings)) {
      if (['DATABASE_URL', 'UNIFIED7_DATABASE_URL', 'ASSET_SYNC_REMOTE_URL', 'ASSET_SYNC_REMOTE_TOKEN', 'SOVEREIGN_LEDGER_BACKEND', 'U7_NATIVE_FILE_RUNTIME_PREPARED'].includes(key)) continue;
      if (env[key] === undefined) env[key] = value;
    }
  }
  return configureTermuxRuntimePaths(env, repoRoot, executable, platform, fileSystem);
}

function preparedTermuxOwnerLedgerPath(env = process.env, executable = process.execPath,
  platform = process.platform, fileSystem = fs) {
  if (!isNativeTermuxRuntime(executable, platform)) {
    if (platform === 'android') throw new Error('TERMUX_STARTUP_UNSUPPORTED_ANDROID_RUNTIME');
    return null;
  }
  if (env.U7_NATIVE_FILE_RUNTIME_PREPARED !== '1' || env.SOVEREIGN_LEDGER_BACKEND !== 'file' || env.PAYOUT_QUEUE_WORKER_ENABLED !== 'false' ||
      !['127.0.0.1', 'localhost', '::1'].includes(env.SOVEREIGN_BIND_HOST)) {
    throw new Error('TERMUX_STARTUP_REQUIRED: start the existing native runtime with start.cjs.');
  }
  excludeTermuxDatabaseUrl(env);
  validateNativeStorePaths(env, fileSystem);
  return env.SOVEREIGN_DB_FILE_PATH;
}

const nativeBindingKeys = ['HOME','SOVEREIGN_DB_FILE_PATH','LEDGER_DB_PATH','SOVEREIGNS_INTERBANK_VAULT_DB',
  'ASSET_SYNC_SNAPSHOT_PATH','SOVEREIGN_CREDENTIALS_FILE','SOVEREIGN_LEDGER_BACKEND',
  'SOVEREIGN_BIND_HOST','PORT','PAYOUT_QUEUE_WORKER_ENABLED','U7_NATIVE_FILE_RUNTIME_PREPARED'];
function captureNativeRuntimeBindings(env = process.env, executable = process.execPath,
  platform = process.platform, fileSystem = fs) {
  if (!preparedTermuxOwnerLedgerPath(env, executable, platform, fileSystem)) return null;
  return Object.freeze(Object.fromEntries(nativeBindingKeys.map(key => [key, env[key]])));
}
function assertNativeRuntimeBindings(bindings, env = process.env, executable = process.execPath,
  platform = process.platform, fileSystem = fs) {
  if (!bindings) return;
  if (!isNativeTermuxRuntime(executable, platform) || nativeBindingKeys.some(key => bindings[key] !== env[key])) {
    throw new Error('TERMUX_STARTUP_PROTECTED_BINDINGS_CHANGED');
  }
  preparedTermuxOwnerLedgerPath(env, executable, platform, fileSystem);
}
async function syncHostedTerminalSecrets(bindings, sync) {
  if (bindings) return false;
  await sync();
  return true;
}

// The normal Linux/hosted dotenv behavior remains unchanged. Native startup
// already loaded its selected file; repeating dotenv would reintroduce hosted URLs.
function loadServerRuntimeConfiguration(env = process.env, repoRoot = process.cwd(),
  executable = process.execPath, platform = process.platform, fileSystem = fs, dotenv = require('dotenv')) {
  if (platform === 'android') {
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
  preparedTermuxOwnerLedgerPath, loadServerRuntimeConfiguration, excludeTermuxDatabaseUrl, readExistingRegularFile,
  captureNativeRuntimeBindings, assertNativeRuntimeBindings, syncHostedTerminalSecrets };
