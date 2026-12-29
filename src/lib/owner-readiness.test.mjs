import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileOwnerReadiness, operationalCredentialReferences, OPERATIONAL_CREDENTIAL_GROUPS } from './owner-readiness.ts';

test('no configuration access without MFA, including a matching owner', () => {
  const result = reconcileOwnerReadiness({mfa:false,binding:'match',catalog:['A'],isConfigured:()=>{assert.fail('must not read')}});
  assert.equal(result.credentialConfiguration,'MFA required');
  assert.equal(result.ownerBinding,'MFA required');
});
test('foreign and unconfigured accounts never read credentials', () => {
  for (const binding of ['mismatch','unconfigured']) {
    const result = reconcileOwnerReadiness({mfa:true,binding,catalog:['A'],isConfigured:()=>{assert.fail('must not read')}});
    assert.equal(result.credentialConfiguration,'Owner binding required');
  }
});
test('deduplicated presence only: configured is not ownership or spending authorization', () => {
  const calls=[];
  const result=reconcileOwnerReadiness({mfa:true,binding:'match',catalog:['A','B','A'],isConfigured:key=>{calls.push(key);return key==='A'}});
  assert.deepEqual(calls,['A','B']);
  assert.equal(result.credentialConfiguration,'1/2 operational settings present; authorization unverified');
  assert.match(result.ownerBinding,/asset ownership not asserted/);
  assert.match(result.executionReadiness,/authorization required/);
  assert(!JSON.stringify(result).includes('"A"'));
});
test('fully populated catalog still cannot grant execution', () => {
  const result=reconcileOwnerReadiness({mfa:true,binding:'match',catalog:['A','B'],isConfigured:()=>true});
  assert.match(result.credentialConfiguration,/2\/2.*authorization unverified/);
  assert.equal(result.executionReadiness,'Operation-specific signer and provider authorization required');
});
test('unavailable and malformed configuration do not report zero or readiness', () => {
  for(const isConfigured of [()=>{throw Error('SECRET_VALUE_DO_NOT_LEAK')},()=> 'bad']) {
    const result=reconcileOwnerReadiness({mfa:true,binding:'match',catalog:['A'],isConfigured});
    assert.equal(result.credentialConfiguration,'Credential configuration unavailable');
    assert(!JSON.stringify(result).includes('SECRET_VALUE_DO_NOT_LEAK'));
  }
  assert.equal(reconcileOwnerReadiness({mfa:true,binding:'match',catalog:[],isConfigured:()=>true}).credentialConfiguration,'Credential catalog unavailable');
});

test('coverage includes existing adapters and excludes custody and bootstrap keys', () => {
  const catalog = operationalCredentialReferences(['MARSHALL_WALLET_PRIVATE_KEY','BTC_SIGNING_WIF','BOOTSTRAP_ADMIN_PASSWORD','WISE_API_TOKEN']);
  for (const key of ['MARSHALL_WALLET_PRIVATE_KEY','BTC_SIGNING_WIF','BOOTSTRAP_ADMIN_PASSWORD','TAPROOT_MUSIG2_MASTER_XPRV']) assert(!catalog.includes(key));
  for (const key of ['WISE_API_TOKEN','CIRCLE_PRODUCTION_API_KEY','KRAKEN_API_KEY','RENDER_API_KEY','DATABASE_URL','GEMINI_API_KEY']) assert(catalog.includes(key));
  assert.equal(catalog.length,new Set(catalog).size);
});
test('provider counts are projected from the existing presence reads without retrieving values', () => {
  const calls=[];
  const result = reconcileOwnerReadiness({mfa:true,binding:'match',catalog:operationalCredentialReferences([]),groups:OPERATIONAL_CREDENTIAL_GROUPS,isConfigured:key=>{calls.push(key);return key==='CIRCLE_PRODUCTION_API_KEY'}});
  assert.match(result.credentialCoverage,/Circle production: 1\/4/);
  assert.equal(calls.length,new Set(calls).size);
  assert(!JSON.stringify(result).includes('CIRCLE_PRODUCTION_API_KEY'));
  assert.match(result.credentialCustody,/original stores/);
});
test('even direct helper input cannot read protected wallet credentials', () => {
  const result = reconcileOwnerReadiness({mfa:true,binding:'match',catalog:['MARSHALL_WALLET_PRIVATE_KEY'],isConfigured:()=>{assert.fail('protected credential must not be read')}});
  assert.equal(result.credentialConfiguration,'Credential catalog unavailable');
});

import { projectOwnershipEvidence, projectSpendabilityEvidence } from './ownership-signing-readiness.ts';
const registered = '0x'+'1'.repeat(40);
const tracked = '0x'+'2'.repeat(40);
const other = '0x'+'3'.repeat(40);
const snapshot = {success:true,observations:[{source:'ONCHAIN_RPC',addressEvidence:'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED',address:tracked}]};
test('registered, watch-only and locked vault evidence are distinct', () => {
  const result = projectOwnershipEvidence({state:{status:'matched',vault:{address:registered}},registeredAddresses:[registered]},snapshot);
  assert.match(result.registeredOwnership,/1 registered/);
  assert.match(result.trackedOwnership,/1 watch-only/);
  assert.match(result.signerEvidence,/does not unlock or sign/);
  assert(!JSON.stringify(result).includes(registered));
});
test('foreign or missing registered vault is never represented as matching', () => {
  assert.match(projectOwnershipEvidence({state:{status:'matched',vault:{address:other}},registeredAddresses:[registered]},snapshot).signerEvidence,/No unique local vault match returned/);
  assert.match(projectOwnershipEvidence(null,snapshot).registeredOwnership,/unavailable/);
  assert.match(projectOwnershipEvidence(null,snapshot).trackedOwnership,/unavailable/);
});
const now = Date.parse('2026-12-28T12:00:00Z');
const railKeys = ['walletSend','bitcoinNativeSend','exchangeTradeAndSwap','eTransferAndBankSettlement','atm','withdrawalDisbursement'];
const report = () => ({success:true,timestamp:new Date(now).toISOString(),allRailsSpendable:true,productionReady:true,rails:Object.fromEntries(railKeys.map(key=>[key,{status:'CONFIGURED_UNVERIFIED',spendable:false}]))});
test('readiness booleans do not override rail evidence', () => {
  const result = projectSpendabilityEvidence(report(),now);
  assert.match(result.spendabilityEvidence,/0\/6/);
  assert.match(result.railEvidence,/Bitcoin send: configured, unverified/);
});
test('stale reports and unverified positive flags cannot assert spending', () => {
  assert.match(projectSpendabilityEvidence(report(), now+301000).spendabilityEvidence,/unavailable/);
  const bad = report();
  bad.rails.walletSend = {status:'CONFIGURED_UNVERIFIED',spendable:true};
  assert.match(projectSpendabilityEvidence(bad,now).spendabilityEvidence,/incomplete/);
  assert.match(projectSpendabilityEvidence(bad,now).railEvidence,/Wallet send: verification unavailable/);
});
