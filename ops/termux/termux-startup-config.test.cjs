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

test('native snapshot output cannot overwrite original ledgers, credentials or SQLite sidecar', () => {
  const f = fixture();
  try {
    const owner = path.join(f.repo, 'src','db','database.json');
    const transaction = path.join(f.home,'.unified7','data','ledger.sqlite');
    const originals = [owner, transaction, path.join(f.repo,'sovereigns_interbank_vault.db'),f.primaryCredentialPath];
    const before = originals.map(x => fs.readFileSync(x));
    const dirAlias = path.join(f.root,'db-alias');
    fs.symlinkSync(path.dirname(owner),dirAlias,'dir');
    const hardlink = path.join(f.root,'owner-hardlink.enc');
    fs.linkSync(owner,hardlink);
    for (const snapshot of [...originals, path.join(dirAlias,path.basename(owner)),hardlink,transaction+'-wal']) {
      assert.throws(() => configureTermuxRuntimePaths({ ASSET_SYNC_SNAPSHOT_PATH:snapshot },f.repo,f.executable,'android'),/SNAPSHOT_STORE_COLLISION/);
    }
    for (const [i,name] of originals.entries()) assert.deepEqual(fs.readFileSync(name),before[i]);
    assert.equal(fs.existsSync(transaction+'-wal'),false);
  } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});

test('native snapshot output rejects final symlinks, dangling links, directories and non-directory ancestors', () => {
  const f = fixture();
  try {
    const owner=path.join(f.repo,'src','db','database.json');
    const link=path.join(f.root,'snapshot-link.enc');
    const dangling=path.join(f.root,'snapshot-dangling.enc');
    fs.symlinkSync(owner,link);
    fs.symlinkSync(path.join(f.root,'missing-file'),dangling);
    for (const snapshot of [link,dangling,f.root,path.join(owner,'snapshot.enc')]) {
      assert.throws(() => configureTermuxRuntimePaths({ASSET_SYNC_SNAPSHOT_PATH:snapshot},f.repo,f.executable,'android'),/SNAPSHOT_INVALID/);
    }
  } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});

test('native snapshot may use a valid new path, rejects repeated-boundary collisions and arbitrary existing files', () => {
  const f=fixture();
  try {
    const owner=path.join(f.repo,'src','db','database.json');
    const alias=path.join(f.root,'snapshot-parent');
    fs.symlinkSync(path.dirname(owner),alias,'dir');
    const snapshot=path.join(alias,'new-dir','snapshot.enc');
    const env={ASSET_SYNC_SNAPSHOT_PATH:snapshot};
    configureTermuxRuntimePaths(env,f.repo,f.executable,'android');
    assert.equal(env.ASSET_SYNC_SNAPSHOT_PATH,snapshot);
    assert.equal(fs.existsSync(path.dirname(snapshot)),false);
    assert.equal(preparedTermuxOwnerLedgerPath(env,f.executable,'android'),owner);
    env.ASSET_SYNC_SNAPSHOT_PATH=path.join(alias,'database.json');
    assert.throws(() => preparedTermuxOwnerLedgerPath(env,f.executable,'android'),/SNAPSHOT_STORE_COLLISION/);
    const env2={};
    configureTermuxRuntimePaths(env2,f.repo,f.executable,'android');
    fs.writeFileSync(env2.ASSET_SYNC_SNAPSHOT_PATH,'unrelated fixture');
    assert.throws(() => preparedTermuxOwnerLedgerPath(env2,f.executable,'android'),/SNAPSHOT_INVALID/);
    const bytes=JSON.stringify({version:1,algorithm:'aes-256-gcm',salt:Buffer.alloc(16).toString('hex'),
      iv:Buffer.alloc(12).toString('hex'),tag:Buffer.alloc(16).toString('hex'),ciphertext:Buffer.from('fixture').toString('base64')});
    fs.writeFileSync(env2.ASSET_SYNC_SNAPSHOT_PATH,bytes);
    assert.equal(preparedTermuxOwnerLedgerPath(env2,f.executable,'android'),owner);
    assert.equal(fs.readFileSync(env2.ASSET_SYNC_SNAPSHOT_PATH,'utf8'),bytes);
  } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});

test('native ledger hardlink aliases are refused at both boundaries', () => {
  const f=fixture();
  try {
    const owner=path.join(f.repo,'src','db','database.json');
    const alias=path.join(f.root,'ledger-hardlink.sqlite');
    fs.linkSync(owner,alias);
    assert.throws(() => configureTermuxRuntimePaths({LEDGER_DB_PATH:alias},f.repo,f.executable,'android'),/DISTINCT_LEDGER_PATHS_REQUIRED/);
    const env={};
    configureTermuxRuntimePaths(env,f.repo,f.executable,'android');
    env.LEDGER_DB_PATH=alias;
    assert.throws(() => preparedTermuxOwnerLedgerPath(env,f.executable,'android'),/DISTINCT_LEDGER_PATHS_REQUIRED/);
  } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});

function nativeLedgerImport(f, ownerFile, action='') {
  const {spawnSync}=require('node:child_process');
  const configModule=path.resolve(__dirname,'termux-startup-config.cjs');
  const ledgerModule=require('node:url').pathToFileURL(path.resolve(__dirname,'../../src/db/ledger.ts')).href;
  const code=`
    import fs from 'node:fs';
    import {createRequire} from 'node:module';
    const require=createRequire(import.meta.url);
    const runtime=require(${JSON.stringify(configModule)});
    const ownerFile=${JSON.stringify(ownerFile)};
    Object.defineProperty(process,'platform',{value:'android'});
    Object.defineProperty(process,'execPath',{value:${JSON.stringify(f.executable)}});
    runtime.prepareTermuxStartup(process.env,${JSON.stringify(f.repo)});
    ${action}
    const {db}=await import(${JSON.stringify(ledgerModule)});
    const state=db.getState();
    console.log(JSON.stringify({users:state.users.map(x=>[x.id,x.passwordHash,x.salt,x.twoFactorSecret]),
      wallets:state.wallets.map(x=>[x.id,x.assetSymbol,x.balance,x.publicAddressEthereum])}));
  `;
  return spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',code],{
    cwd:path.resolve(__dirname,'../..'),encoding:'utf8',
    env:{PATH:process.env.PATH,HOME:f.home,TMPDIR:process.env.TMPDIR||os.tmpdir(),NODE_ENV:'production',
      SOVEREIGN_DB_FILE_PATH:ownerFile,SOVEREIGN_DB_ENCRYPTION_KEY:'synthetic-key-for-test-32-characters-minimum',
      BOOTSTRAP_ADMIN_EMAIL:'fixture@example.invalid',BOOTSTRAP_ADMIN_PASSWORD:'fixture-password-long',
      BOOTSTRAP_ADMIN_TOTP_SECRET:'JBSWY3DPEHPK3PXP',OWNER_EMAIL:'fixture@example.invalid',
      OWNER_OPEN_ID:'fixture-owner',MARSHALL_ADDRESS:'0x0000000000000000000000000000000000000001'}
  });
}
const nativeOwnerFixture={
  users:[{id:'fixture-owner',email:'fixture@example.invalid',name:'Fixture Owner',passwordHash:'unchanged-hash',salt:'unchanged-salt',
    twoFactorSecret:'unchanged-totp',twoFactorEnabled:true,kycLevel:2,citizenship:'CA',identityLocked:true,productionMode:'live',
    blockchainLinked:true,lockedToEmail:'fixture@example.invalid',lockedAt:'2026-01-01T00:00:00Z'}],
  wallets:[{id:'fixture-wallet',userId:'fixture-owner',assetSymbol:'ETH',balance:1.25,
    publicAddressEthereum:'0x0000000000000000000000000000000000000002',publicAddressBitcoin:'',identityLocked:true,productionMode:'live',
    blockchainLinked:true,lockedToEmail:'fixture@example.invalid',lockedAt:'2026-01-01T00:00:00Z'}],
  transactions:[],auditLogs:[],yieldDestinations:[],assets:[{id:'historical-fixture'}]
};
test('native original-shaped owner ledger loads byte-for-byte unchanged despite legacy bootstrap variables', () => {
  const f=fixture();
  try {
    const owner=path.join(f.repo,'src','db','database.json');
    const bytes=JSON.stringify(nativeOwnerFixture,null,2);
    fs.writeFileSync(owner,bytes);
    const child=nativeLedgerImport(f,owner);
    assert.equal(child.status,0,child.stderr);
    assert.deepEqual(JSON.parse(child.stdout.trim().split('\n').at(-1)),{users:[['fixture-owner','unchanged-hash','unchanged-salt','unchanged-totp']],
      wallets:[['fixture-wallet','ETH',1.25,'0x0000000000000000000000000000000000000002']]});
    assert.equal(fs.readFileSync(owner,'utf8'),bytes);
    assert.equal(fs.existsSync(path.join(path.dirname(owner),'bootstrap.lock')),false);
  } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});
test('native malformed or empty owner state and missing-file race reject without mutation', () => {
  const f=fixture();
  try {
    const owner=path.join(f.repo,'src','db','database.json');
    for (const bytes of ['{','{}',JSON.stringify({users:[],wallets:[],transactions:[],auditLogs:[]}),
      JSON.stringify({...nativeOwnerFixture,wallets:[null]})]) {
      fs.writeFileSync(owner,bytes);
      const child=nativeLedgerImport(f,owner);
      assert.notEqual(child.status,0,child.stdout);
      assert.equal(fs.readFileSync(owner,'utf8'),bytes);
      assert.equal(fs.existsSync(path.join(path.dirname(owner),'bootstrap.lock')),false);
    }
    fs.writeFileSync(owner,JSON.stringify(nativeOwnerFixture));
    const child=nativeLedgerImport(f,owner,'fs.rmSync(ownerFile);');
    assert.notEqual(child.status,0,child.stdout);
    assert.equal(fs.existsSync(owner),false);
    assert.equal(fs.existsSync(path.join(path.dirname(owner),'bootstrap.lock')),false);
  } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});

test('native secret initialization never invokes remote PIN export and rejects changed protected bindings', async () => {
  const f=fixture();
  const {captureNativeRuntimeBindings,assertNativeRuntimeBindings,syncHostedTerminalSecrets}=require('./termux-startup-config.cjs');
  try {
    const env={SOV_PIN:'synthetic-pin',DATABASE_URL:'fixture',ASSET_SYNC_REMOTE_URL:'https://fixture.invalid',ASSET_SYNC_REMOTE_TOKEN:'fixture'};
    prepareTermuxStartup(env,f.repo,f.executable,'android');
    assert.equal(env.DATABASE_URL,undefined);
    assert.equal(env.ASSET_SYNC_REMOTE_URL,undefined);
    assert.equal(env.ASSET_SYNC_REMOTE_TOKEN,undefined);
    const bindings=captureNativeRuntimeBindings(env,f.executable,'android');
    let calls=0;
    assert.equal(await syncHostedTerminalSecrets(bindings,()=>{calls++;}),false);
    assert.equal(calls,0);
    env.DATABASE_URL='late-fixture';
    env.ASSET_SYNC_REMOTE_URL='https://late-fixture.invalid';
    env.ASSET_SYNC_REMOTE_TOKEN='late-fixture';
    assertNativeRuntimeBindings(bindings,env,f.executable,'android');
    assert.equal(env.DATABASE_URL,undefined);
    assert.equal(env.ASSET_SYNC_REMOTE_URL,undefined);
    assert.equal(env.ASSET_SYNC_REMOTE_TOKEN,undefined);
    env.PAYOUT_QUEUE_WORKER_ENABLED='true';
    assert.throws(()=>assertNativeRuntimeBindings(bindings,env,f.executable,'android'),/PROTECTED_BINDINGS_CHANGED/);
    assert.equal(await syncHostedTerminalSecrets(null,()=>{calls++;}),true);
    assert.equal(calls,1);
    assert.throws(()=>preparedTermuxOwnerLedgerPath({},'/unrecognized/android/node','android'),/UNSUPPORTED_ANDROID_RUNTIME/);
    assert.equal(captureNativeRuntimeBindings({},'/usr/bin/node','linux'),null);
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});

test('native transactional ledger inspection does not create or rewrite original SQLite bytes', async () => {
  const f=fixture();
  const SQL=await require('sql.js')();
  const initial=new SQL.Database();
  initial.run('CREATE TABLE wise_processed_events(event_id TEXT PRIMARY KEY); INSERT INTO wise_processed_events VALUES (\'fixture\');');
  const bytes=Buffer.from(initial.export());
  initial.close();
  const transaction=path.join(f.home,'.unified7','data','ledger.sqlite');
  const {spawnSync}=require('node:child_process');
  const configModule=path.resolve(__dirname,'termux-startup-config.cjs');
  const ledgerModule=require('node:url').pathToFileURL(path.resolve(__dirname,'../../src/lib/transactional-ledger.ts')).href;
  const run=(action='',afterInit='')=>spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',`
    import fs from 'node:fs'; import {createRequire} from 'node:module';
    const require=createRequire(import.meta.url);
    Object.defineProperty(process,'platform',{value:'android'});
    Object.defineProperty(process,'execPath',{value:${JSON.stringify(f.executable)}});
    require(${JSON.stringify(configModule)}).prepareTermuxStartup(process.env,${JSON.stringify(f.repo)});
    ${action}
    const {TransactionalLedgerEngine}=await import(${JSON.stringify(ledgerModule)});
    await TransactionalLedgerEngine.init();
    ${afterInit}
  `],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8',env:{PATH:process.env.PATH,HOME:f.home,TMPDIR:process.env.TMPDIR||os.tmpdir(),NODE_ENV:'production'}});
  try {
    fs.writeFileSync(transaction,bytes);
    const result=run();
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(fs.readFileSync(transaction),bytes);
    const entry = "await TransactionalLedgerEngine.recordTransaction({id:'synthetic-entry',amount:1,currency:'USD',status:'SETTLED',created_at:new Date().toISOString()});";
    const journalRace = run('', "fs.writeFileSync(process.env.LEDGER_DB_PATH+'-wal','synthetic-wal');" + entry);
    assert.notEqual(journalRace.status,0,journalRace.stdout);
    assert.deepEqual(fs.readFileSync(transaction),bytes);
    assert.equal(fs.readFileSync(transaction+'-wal','utf8'),'synthetic-wal');
    fs.rmSync(transaction+'-wal');
    const explicitFixture=run('',entry);
    assert.equal(explicitFixture.status,0,explicitFixture.stderr);
    const persisted=new SQL.Database(fs.readFileSync(transaction));
    assert.equal(persisted.exec('SELECT event_id FROM wise_processed_events')[0].values[0][0],'fixture');
    assert.equal(persisted.exec('SELECT id FROM ledger_entries')[0].values[0][0],'synthetic-entry');
    persisted.close();
    const missing=run('fs.rmSync(process.env.LEDGER_DB_PATH);');
    assert.notEqual(missing.status,0,missing.stdout);
    assert.equal(fs.existsSync(transaction),false);
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});

test('native snapshot store writes encrypted local fixture only despite late remote aliases', () => {
  const f=fixture();
  const {spawnSync}=require('node:child_process');
  const configModule=path.resolve(__dirname,'termux-startup-config.cjs');
  const snapshotModule=require('node:url').pathToFileURL(path.resolve(__dirname,'../../src/lib/unified-asset-snapshot-store.ts')).href;
  const snapshot=path.join(f.home,'.unified7','data','unified7-asset-snapshots.enc');
  try {
    const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',`
      import fs from 'node:fs'; import {createRequire} from 'node:module';
      const require=createRequire(import.meta.url);
      Object.defineProperty(process,'platform',{value:'android'});
      Object.defineProperty(process,'execPath',{value:${JSON.stringify(f.executable)}});
      require(${JSON.stringify(configModule)}).prepareTermuxStartup(process.env,${JSON.stringify(f.repo)});
      const snapshot=await import(${JSON.stringify(snapshotModule)});
      let remoteCalls=0;
      globalThis.fetch=async()=>{remoteCalls++; throw new Error('unexpected remote request');};
      process.env.ASSET_SYNC_REMOTE_URL='https://fixture.invalid';
      process.env.ASSET_SYNC_REMOTE_TOKEN='fixture-token';
      const output=await snapshot.saveEncryptedUnifiedAssetSnapshots({generatedAt:new Date().toISOString(),users:{fixture:{label:'fixture-only'}}});
      if(output!==process.env.ASSET_SYNC_SNAPSHOT_PATH || remoteCalls!==0) throw new Error('wrong output destination');
      require(${JSON.stringify(configModule)}).preparedTermuxOwnerLedgerPath();
      const found=await snapshot.readEncryptedUnifiedAssetSnapshot('fixture');
      if(found?.snapshot?.label!=='fixture-only' || remoteCalls!==0) throw new Error('readback failure');
      process.env.ASSET_SYNC_SNAPSHOT_PATH=process.env.SOVEREIGN_DB_FILE_PATH;
      try {await snapshot.saveEncryptedUnifiedAssetSnapshots({}); throw new Error('unguarded overwrite');}
      catch(e) {if(!String(e.message).includes('PROTECTED_BINDINGS_CHANGED')) throw e;}
    `],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8',env:{PATH:process.env.PATH,HOME:f.home,
      TMPDIR:process.env.TMPDIR||os.tmpdir(),NODE_ENV:'production',SOVEREIGN_ENCRYPTION_KEY:'synthetic-key-for-test-32-characters-minimum'}});
    assert.equal(result.status,0,result.stderr);
    const encrypted=fs.readFileSync(snapshot,'utf8');
    assert.equal(JSON.parse(encrypted).algorithm,'aes-256-gcm');
    assert.equal(encrypted.includes('fixture-only'),false);
    assert.equal(fs.readFileSync(path.join(f.repo,'src','db','database.json'),'utf8'),'{}');
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});

test('explicit existing /data defaults are preserved, but missing known copied defaults map to original native files', () => {
  const f=fixture();
  try {
    const mount=path.join(f.root,'fixture-data-mount');
    fs.mkdirSync(mount);
    fs.writeFileSync(path.join(mount,'database.json'),'{}');
    const map=name=>typeof name==='string' && (name==='/data'||name.startsWith('/data/'))?path.join(mount,name.slice(5)):name;
    const fake={...fs};
    for (const method of ['lstatSync','realpathSync','statSync','existsSync','openSync']) {
      fake[method]=(name,...args)=>fs[method](map(name),...args);
    }
    const env={SOVEREIGN_DB_FILE_PATH:'/data/database.json'};
    configureTermuxRuntimePaths(env,f.repo,f.executable,'android',fake);
    assert.equal(env.SOVEREIGN_DB_FILE_PATH,'/data/database.json');
    fs.rmSync(path.join(mount,'database.json'));
    const missing={SOVEREIGN_DB_FILE_PATH:'/data/database.json'};
    configureTermuxRuntimePaths(missing,f.repo,f.executable,'android',fake);
    assert.equal(missing.SOVEREIGN_DB_FILE_PATH,path.join(f.repo,'src','db','database.json'));
    fake.lstatSync=(name,...args)=>{if(name==='/data/database.json'){const e=new Error('unavailable');e.code='EACCES';throw e;}return fs.lstatSync(map(name),...args);};
    assert.throws(()=>configureTermuxRuntimePaths({SOVEREIGN_DB_FILE_PATH:'/data/database.json'},f.repo,f.executable,'android',fake),/CONFIGURED_PATH_UNAVAILABLE/);
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});

test('native nonempty WAL or rollback journal blocks load without altering SQLite or its journal', () => {
  const f=fixture();
  try {
    const env={};
    const transaction=path.join(f.home,'.unified7','data','ledger.sqlite');
    const main=fs.readFileSync(transaction);
    configureTermuxRuntimePaths(env,f.repo,f.executable,'android');
    for (const suffix of ['-wal','-journal']) {
      const sidecar=transaction+suffix;
      const journal=Buffer.from('committed-fixture-journal');
      fs.writeFileSync(sidecar,journal);
      assert.throws(()=>preparedTermuxOwnerLedgerPath(env,f.executable,'android'),/JOURNAL_RECOVERY_REQUIRED/);
      assert.throws(()=>configureTermuxRuntimePaths({},f.repo,f.executable,'android'),/JOURNAL_RECOVERY_REQUIRED/);
      assert.deepEqual(fs.readFileSync(sidecar),journal);
      assert.deepEqual(fs.readFileSync(transaction),main);
      fs.rmSync(sidecar);
    }
    fs.writeFileSync(transaction+'-wal','');
    assert.equal(configureTermuxRuntimePaths({},f.repo,f.executable,'android').configured,true);
    assert.equal(fs.statSync(transaction+'-wal').size,0);
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});

test('credential source substitution between validation and read fails closed', () => {
  const f=fixture();
  try {
    const original=fs.readFileSync(f.primaryCredentialPath);
    const moved=path.join(f.root,'original-config');
    const replacement=path.join(f.root,'replacement-config');
    fs.writeFileSync(replacement,'FIXTURE_REPLACEMENT=true');
    const fake={...fs,openSync(name,...args){
      if(name===f.primaryCredentialPath && !fs.existsSync(moved)){
        fs.renameSync(name,moved); fs.symlinkSync(replacement,name);
      }
      return fs.openSync(name,...args);
    }};
    const env={};
    assert.throws(()=>prepareTermuxStartup(env,f.repo,f.executable,'android',fake),/CREDENTIAL_BOOTSTRAP_FAILED/);
    assert.equal(env.FIXTURE_REPLACEMENT,undefined);
    assert.deepEqual(fs.readFileSync(moved),original);
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});

test('existing native snapshot encrypted under another key is never overwritten', () => {
  const f=fixture();
  const {spawnSync}=require('node:child_process');
  const configModule=path.resolve(__dirname,'termux-startup-config.cjs');
  const snapshotModule=require('node:url').pathToFileURL(path.resolve(__dirname,'../../src/lib/unified-asset-snapshot-store.ts')).href;
  const filename=path.join(f.home,'.unified7','data','unified7-asset-snapshots.enc');
  const run=(key,action)=>spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',`
    import {createRequire} from 'node:module';
    const require=createRequire(import.meta.url);
    Object.defineProperty(process,'platform',{value:'android'});
    Object.defineProperty(process,'execPath',{value:${JSON.stringify(f.executable)}});
    require(${JSON.stringify(configModule)}).prepareTermuxStartup(process.env,${JSON.stringify(f.repo)});
    const snapshot=await import(${JSON.stringify(snapshotModule)});
    ${action}
  `],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8',env:{PATH:process.env.PATH,HOME:f.home,TMPDIR:process.env.TMPDIR||os.tmpdir(),NODE_ENV:'production',SOVEREIGN_ENCRYPTION_KEY:key}});
  try {
    const good='synthetic-original-key-for-fixture-32-characters';
    const wrong='synthetic-other-key-for-fixture-32-characters-minimum';
    const action="await snapshot.saveEncryptedUnifiedAssetSnapshots({generatedAt:new Date().toISOString(),users:{fixture:{balance:'fixture'}}});";
    assert.equal(run(good,action).status,0);
    const bytes=fs.readFileSync(filename);
    const rejected=run(wrong,action);
    assert.notEqual(rejected.status,0);
    assert.match(rejected.stderr,/TERMUX_SNAPSHOT_ORIGINAL_AUTHENTICATION_REQUIRED/);
    assert.deepEqual(fs.readFileSync(filename),bytes);
    assert.equal(run(good,action).status,0);
    assert.notDeepEqual(fs.readFileSync(filename),bytes);
  } finally {fs.rmSync(f.root,{recursive:true,force:true});}
});
