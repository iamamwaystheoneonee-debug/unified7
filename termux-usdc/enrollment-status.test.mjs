import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, unlinkSync, symlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {classifyEnrollment, classifySignerConfiguration, enrollmentStatus, inspectEnrollment} from './enrollment-status.mjs'

const fixture={from:'0x'+'12'.repeat(20),binding:{alias:'synthetic',challenge:'synthetic'},box:{salt:'s',ciphertextHex:'never-return',saltHex:'x',ivHex:'x'},contacts:[]}
test('legacy and sealed V2 format are distinguished, but source remains unverified',()=>{
  assert.equal(classifyEnrollment(fixture),'LEGACY_ENCRYPTED_ENVELOPE_UNVERIFIED')
  assert.equal(classifyEnrollment({...fixture,version:2}),'SEALED_V2_SOURCE_UNVERIFIED')
  assert.equal(classifyEnrollment({...fixture,version:99}),'UNRECOGNIZED_ENVELOPE')
  assert.equal(classifyEnrollment({version:2}),'UNRECOGNIZED_ENVELOPE')
})
test('only an explicitly configured exact loopback URL receives an unverified configuration label',()=>{
  assert.equal(classifySignerConfiguration(undefined),'UNSET')
  assert.equal(classifySignerConfiguration('http://127.0.0.1:8545/'),'LOOPBACK_CONFIGURED_UNVERIFIED')
  for (const bad of ['http://127.0.0.1.example.invalid','http://user:secret@127.0.0.1','http://127.0.0.1/#secret','http://127.0.0.1/?secret=example','http://127.1','https://evil.invalid','file:///tmp/synthetic']) {
    assert.equal(classifySignerConfiguration(bad),'UNSUPPORTED_CONFIGURATION')
  }
})
test('status output contains only fixed classifications, not secrets, addresses, or file locations',()=>{
  const env={U7_SIGNER_RPC:'https://secret.invalid',U7_SESSION_FILE:'/private/credential',U7_LOCAL_SESSION_FILE:'/device/credential'}
  const result=enrollmentStatus(env,'SEALED_V2_SOURCE_UNVERIFIED')
  assert.deepEqual(result,{enrollment:'SEALED_V2_SOURCE_UNVERIFIED',signerConfiguration:'UNSUPPORTED_CONFIGURATION',hostedSessionConfigured:true,localSessionConfigured:true,signingAuthority:'NOT_VERIFIED',spendability:'NOT_VERIFIED'})
  assert.doesNotMatch(JSON.stringify(result),/secret|credential|0x/)
})

test('bounded read-only inspection of synthetic files preserves envelope and rejects unsafe aliases',()=>{
  const root=mkdtempSync(join(tmpdir(),'u7-enrollment-test-'))
  try {
    assert.equal(inspectEnrollment(root),'NOT_FOUND')
    const base=join(root,'.unified7')
    const dir=join(base,'usdc')
    mkdirSync(base,{mode:0o700})
    mkdirSync(dir,{mode:0o700})
    const file=join(dir,'wallet.json')
    const contents=JSON.stringify({...fixture,version:2})
    writeFileSync(file,contents,{mode:0o600})
    assert.equal(inspectEnrollment(root),'SEALED_V2_SOURCE_UNVERIFIED')
    assert.equal(readFileSync(file,'utf8'),contents)
    chmodSync(file,0o644)
    assert.equal(inspectEnrollment(root),'UNAVAILABLE_OR_UNSAFE')
    unlinkSync(file)
    const target=join(root,'synthetic-target.json')
    writeFileSync(target,contents,{mode:0o600})
    symlinkSync(target,file)
    assert.equal(inspectEnrollment(root),'UNAVAILABLE_OR_UNSAFE')
    unlinkSync(file)
    writeFileSync(file,Buffer.alloc(1024*1024+1),{mode:0o600})
    assert.equal(inspectEnrollment(root),'UNAVAILABLE_OR_UNSAFE')
  } finally { rmSync(root,{recursive:true,force:true}) }
})
