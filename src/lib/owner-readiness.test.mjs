import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileOwnerReadiness } from './owner-readiness.ts';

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
