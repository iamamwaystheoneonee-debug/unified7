const {verifyExistingAccount: verify, checkRuntime} = require('../dist/account-check.cjs');
const assert = require('node:assert/strict');
assert.equal(typeof checkRuntime, 'function');
const env = {UNIFIED7_EXISTING_ACCOUNT_EMAIL:'user@example.invalid',
  DISABLE_DEFAULT_OWNER_BOOTSTRAP:'true', UNIFIED7_PUBLIC_RECOVERY:'false',
  SOVEREIGN_LEDGER_BACKEND:'postgres',DATABASE_URL:'unused'};
const user = {id:'a',email:'USER@example.invalid',passwordHash:'fixture',salt:'fixture'};
const read = users => () => JSON.stringify({users,wallets:[],transactions:[],auditLogs:[],yieldDestinations:[]});
verify(env,read([user]));
verify({...env,UNIFIED7_EXISTING_ACCOUNT_ID:'a'},read([user]));
assert.throws(() => verify({...env,UNIFIED7_EXISTING_ACCOUNT_ID:'wrong'},read([user])),/ACCOUNT_MISMATCH/);
for (const users of [[],[user,user],[{...user,id:'b',email:'other@example.invalid'}],[{...user,email:'other@example.invalid'}],
  [{...user,salt:''}],[{...user,passwordHash:''}]]) {
  assert.throws(() => verify(env,read(users)),/ACCOUNT_MISMATCH/);
}
for (const config of [{BOOTSTRAP_ADMIN_PASSWORD:'set'},{DISABLE_DEFAULT_OWNER_BOOTSTRAP:''},
  {SOVEREIGN_LEDGER_BACKEND:'file'},{UNIFIED7_PUBLIC_RECOVERY:'true'},{DATABASE_URL:''}]) {
  assert.throws(() => verify({...env,...config},read([user])),/ACCOUNT_CONFIGURATION_REQUIRED/);
}
assert.throws(() => verify(env,()=> '{}'),/INVALID_LEDGER/);
assert.throws(() => verify(env,()=> { throw Error('read failed'); }),/read failed/);
