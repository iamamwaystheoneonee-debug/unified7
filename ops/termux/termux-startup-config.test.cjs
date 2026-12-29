const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { configureTermuxRuntimePaths, excludeTermuxDatabaseUrl, prepareTermuxStartup, preparedTermuxOwnerLedgerPath, loadServerRuntimeConfiguration } = require('./termux-startup-config.cjs');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-termux-start-'));
  const usr = path.join(root, 'data', 'data', 'com.termux', 'files', 'usr');
  const home = path.join(root, 'data', 'data', 'com.termux', 'files', 'home');
  const executable = path.join(usr, 'bin', 'node');
  const repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(home, '.unified7', 'data'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'src', 'db'), { recursive: true });
  fs.mkdirSync(path.join(home, 'projects', 'unified7', 'archive-fixture'), { recursive: true });
  fs.mkdirSync(path.dirname(executable), { recursive: true });
  fs.writeFileSync(path.join(home, '.unified7', 'data', 'ledger.sqlite'), 'existing sqlite fixture');
  fs.writeFileSync(path.join(repo, 'src', 'db', 'database.json'), '{}');
  fs.writeFileSync(path.join(repo, 'sovereigns_interbank_vault.db'), 'existing vault fixture');
  const primaryCredentialPath = path.join(home, 'projects', 'unified7', '.env');
  const backupCredentialPath = path.join(home, 'projects', 'unified7', 'archive-fixture', '.env');
  fs.writeFileSync(primaryCredentialPath, 'DATABASE_URL=preserved-config-fixture\nopaque protected config fixture\n', { mode: 0o600 });
  fs.writeFileSync(backupCredentialPath, 'opaque backup fixture\n', { mode: 0o600 });
  return { root, repo, executable, home, primaryCredentialPath, backupCredentialPath };
}

test('Termux startup binds the existing stores and moves production snapshot default into protected home data', () => {
  const { root, repo, executable, home, primaryCredentialPath } = fixture();
  const env = {
    LEDGER_DB_PATH: '/data/ledger.sqlite',
    SOVEREIGN_DB_FILE_PATH: '/data/database.json',
    SOVEREIGNS_INTERBANK_VAULT_DB: 'sovereigns_interbank_vault.db',
    ASSET_SYNC_SNAPSHOT_PATH: '/data/unified7-asset-snapshots.enc',
  };
  try {
    const result = configureTermuxRuntimePaths(env, repo, executable, 'android');
    assert.equal(result.configured, true);
    assert.equal(env.SOVEREIGN_DB_FILE_PATH, path.join(repo, 'src', 'db', 'database.json'));
    assert.equal(env.LEDGER_DB_PATH, path.join(home, '.unified7', 'data', 'ledger.sqlite'));
    assert.equal(env.SOVEREIGNS_INTERBANK_VAULT_DB, path.join(repo, 'sovereigns_interbank_vault.db'));
    assert.equal(env.ASSET_SYNC_SNAPSHOT_PATH, path.join(home, '.unified7', 'data', 'unified7-asset-snapshots.enc'));
    assert.equal(env.SOVEREIGN_CREDENTIALS_FILE, primaryCredentialPath);
    assert.equal(env.HOME, home);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Termux startup preserves explicit store paths and non-Termux startup remains unchanged', () => {
  const { root, repo, executable } = fixture();
  const customPath = path.join(root, 'custom.sqlite');
  fs.writeFileSync(customPath, 'existing custom db');
  const termuxEnv = {
    LEDGER_DB_PATH: customPath,
    SOVEREIGN_DB_FILE_PATH: path.join(repo, 'src', 'db', 'database.json'),
    SOVEREIGNS_INTERBANK_VAULT_DB: path.join(repo, 'sovereigns_interbank_vault.db'),
    ASSET_SYNC_SNAPSHOT_PATH: path.join(root, 'custom-snapshot.enc')
  };
  const desktopEnv = { LEDGER_DB_PATH: '/data/ledger.sqlite' };
  try {
    const result = configureTermuxRuntimePaths(termuxEnv, repo, executable, 'android');
    assert.equal(result.transactionalLedger, customPath);
    assert.equal(termuxEnv.ASSET_SYNC_SNAPSHOT_PATH, path.join(root, 'custom-snapshot.enc'));
    assert.deepEqual(configureTermuxRuntimePaths(desktopEnv, repo, '/usr/bin/node', 'linux'), { configured: false });
    assert.deepEqual(desktopEnv, { LEDGER_DB_PATH: '/data/ledger.sqlite' });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Termux startup refuses missing existing ledgers instead of creating replacement database files', () => {
  const { root, repo, executable, home } = fixture();
  fs.rmSync(path.join(home, '.unified7', 'data', 'ledger.sqlite'));
  try {
    assert.throws(() => configureTermuxRuntimePaths({}, repo, executable, 'android'), /TERMUX_STARTUP_TRANSACTIONAL_LEDGER_MISSING/);
    assert.equal(fs.existsSync(path.join(home, '.unified7', 'data', 'ledger.sqlite')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Termux startup binds one available original credentials file without selecting an unrelated archive', () => {
  const { root, repo, executable, home, primaryCredentialPath, backupCredentialPath } = fixture();
  fs.rmSync(primaryCredentialPath);
  try {
    const env = {};
    const result = configureTermuxRuntimePaths(env, repo, executable, 'android');
    assert.equal(result.credentialsConfigured, false);
    assert.equal(env.SOVEREIGN_CREDENTIALS_FILE, undefined);
    const noCredentials = configureTermuxRuntimePaths({}, repo, executable, 'android');
    assert.equal(noCredentials.credentialsConfigured, false);
    const repoEnvPath = path.join(repo, '.env');
    fs.writeFileSync(repoEnvPath, 'opaque repo env fixture\n', { mode: 0o600 });
    const repoEnv = {};
    const repoResult = configureTermuxRuntimePaths(repoEnv, repo, executable, 'android');
    assert.equal(repoResult.credentialsConfigured, true);
    assert.equal(repoEnv.SOVEREIGN_CREDENTIALS_FILE, repoEnvPath);
    assert.equal(fs.existsSync(path.join(home, '.unified7', 'data', 'ledger.sqlite')), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Termux excludes copied DATABASE_URL from runtime while preserving the saved config file', () => {
  const { root, repo, executable, primaryCredentialPath } = fixture();
  const env = { DATABASE_URL: 'render-database-fixture' };
  try {
    configureTermuxRuntimePaths(env, repo, executable, 'android');
    assert.equal(env.DATABASE_URL, undefined);
    assert.match(fs.readFileSync(primaryCredentialPath, 'utf8'), /^DATABASE_URL=preserved-config-fixture/m);
    const loadedConfigEnv = { DATABASE_URL: 'render-database-fixture' };
    excludeTermuxDatabaseUrl(loadedConfigEnv);
    assert.equal(loadedConfigEnv.DATABASE_URL, undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('owner ledger and transactional SQLite paths remain distinct', () => {
  const { root, repo, executable, home } = fixture();
  const env = {};
  try {
    const result = configureTermuxRuntimePaths(env, repo, executable, 'android');
    assert.equal(result.ownerLedger, path.join(repo, 'src', 'db', 'database.json'));
    assert.equal(result.transactionalLedger, path.join(home, '.unified7', 'data', 'ledger.sqlite'));
    assert.notEqual(result.ownerLedger, result.transactionalLedger);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('native startup uses the explicit owner ledger and does not reload database URL aliases', () => {
  const { root, repo, executable, primaryCredentialPath } = fixture();
  const owner = path.join(root, 'existing-owner.json');
  fs.writeFileSync(owner, '{"fixture":true}');
  const config = `SOVEREIGN_DB_FILE_PATH=${owner}\nDATABASE_URL=fixture\nUNIFIED7_DATABASE_URL=fixture\nSOVEREIGN_LEDGER_BACKEND=postgres\n`;
  fs.writeFileSync(primaryCredentialPath, config);
  const env = { DATABASE_URL: 'fixture', UNIFIED7_DATABASE_URL: 'fixture' };
  try {
    prepareTermuxStartup(env, repo, executable, 'android');
    assert.equal(preparedTermuxOwnerLedgerPath(env, executable, 'android'), owner);
    assert.equal(env.SOVEREIGN_LEDGER_BACKEND, 'file');
    assert.equal(env.DATABASE_URL, undefined);
    assert.equal(env.UNIFIED7_DATABASE_URL, undefined);
    env.DATABASE_URL = 'reloaded-fixture'; env.UNIFIED7_DATABASE_URL = 'reloaded-fixture';
    const dotenv = { config() { throw Error('Native must not reload dotenv'); } };
    assert.equal(loadServerRuntimeConfiguration(env, repo, executable, 'android', fs, dotenv).credentialFile, primaryCredentialPath);
    assert.equal(env.DATABASE_URL, undefined);
    assert.equal(env.UNIFIED7_DATABASE_URL, undefined);
    assert.equal(fs.readFileSync(primaryCredentialPath, 'utf8'), config);
    assert.equal(fs.readFileSync(owner, 'utf8'), '{"fixture":true}');
    fs.rmSync(owner);
    assert.throws(() => preparedTermuxOwnerLedgerPath(env, executable, 'android'), /OWNER_LEDGER_MISSING/);
    assert.equal(fs.existsSync(owner), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('explicit missing credentials and duplicate store bindings are rejected', () => {
  const { root, repo, executable } = fixture();
  try {
    const absent = path.join(root, 'absent.env');
    assert.throws(() => prepareTermuxStartup({SOVEREIGN_CREDENTIALS_FILE: absent}, repo, executable, 'android'), /SECRET_CONFIG_FILE_INVALID/);
    const owner = path.join(repo, 'src', 'db', 'database.json');
    assert.throws(() => configureTermuxRuntimePaths({ LEDGER_DB_PATH: owner }, repo, executable, 'android'), /DISTINCT_LEDGER_PATHS_REQUIRED/);
    assert.throws(() => preparedTermuxOwnerLedgerPath({}, executable, 'android'), /TERMUX_STARTUP_REQUIRED/);
    assert.equal(preparedTermuxOwnerLedgerPath({U7_NATIVE_FILE_RUNTIME_PREPARED:'1'}, executable, 'linux'), null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('Linux runtime retains its normal dotenv configuration and database URL', () => {
  const { root, repo } = fixture();
  const filename = path.join(repo, '.env');
  fs.writeFileSync(filename, 'fixture=true');
  const env = { SOVEREIGN_CREDENTIALS_FILE: filename, DATABASE_URL: 'fixture', U7_NATIVE_FILE_RUNTIME_PREPARED: '1' };
  const calls = [];
  try {
    const result = loadServerRuntimeConfiguration(env, repo, '/usr/bin/node', 'linux', fs, { config(opts) { calls.push(opts); } });
    assert.equal(result.credentialFile, filename);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].path, filename);
    assert.equal(calls[1].override, false);
    assert.equal(env.DATABASE_URL, 'fixture');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
