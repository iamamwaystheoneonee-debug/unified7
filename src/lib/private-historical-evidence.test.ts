import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPrivateHistoricalEvidenceHandler } from '../../api/private-historical-evidence';
import { parseHistoricalEvidenceRegister, readHistoricalEvidence } from './private-historical-evidence';

const email = 'owner@example.test';
const configured = {
  ownerUserId: 'fixture-owner',
  register: {
    schema: 'UNIFIED7_HISTORICAL_VERIFICATION_V1',
    asOf: '2026-12-27',
    sections: [{ title: 'Wallet registration', entries: [
      { date: '2026-12-27', classification: 'RECORDED_STATUS', record: 'SPENDABLE_ACTIVE (historically recorded)', source: 'Example register, p. 1' },
      { date: '2026-12-27', classification: 'LIMITATION', record: 'Current spendability is not established.', source: 'Example register, p. 2' }
    ] }]
  }
};
const user = { id: 'fixture-owner', email, sid: 'fixture-sid', exp: 9999999999, mfa: true, mfaVersion: 1 };
function setup(raw = JSON.stringify(configured), revoked = false) {
  const handler = createPrivateHistoricalEvidenceHandler({
    readAccount: id => ({ id, email: id === user.id ? email : 'another@example.test', twoFactorEnabled: true, mfaVersion: 1 }),
    isRevoked: () => revoked,
    readRegister: () => raw,
  });
  return (session: any, expected = email) => {
    let status = 200, body: any; const headers: Record<string,string> = {};
    const res: any = { setHeader(k:string,v:string){ headers[k]=v; }, status(n:number){status=n;return res;}, json(value:any){body=value;return res;} };
    handler({ user:session, get: (k:string)=>k==='X-U7-Expected-Account'?expected:undefined }, res);
    return {status,body,headers};
  };
}
test('private register validates only bounded display-only historical rows', () => {
  assert.deepEqual(parseHistoricalEvidenceRegister(configured.register), configured.register);
  assert.equal(parseHistoricalEvidenceRegister({...configured.register, spendability:'ACTIVE'}), null);
  assert.equal(parseHistoricalEvidenceRegister({...configured.register, sections: [{title:'Bad', entries:[{...configured.register.sections[0].entries[0], privateKey:'fixture'}]}]}), null);
  assert.equal(parseHistoricalEvidenceRegister({...configured.register, sections: [{title:'Bad', entries:[{...configured.register.sections[0].entries[0], classification:'LIVE'}]}]}), null);
});
test('configured exact owner alone can see no-store historical evidence with no grant', () => {
  const r = setup()(user);
  assert.equal(r.status,200); assert.equal(r.headers['Cache-Control'],'private, no-store');
  assert.equal(r.body.scopeEmail,email); assert.deepEqual(r.body.register,configured.register);
  assert.equal(r.body.historicalOnly,true); assert.equal(r.body.spendability,'NOT_ASSERTED');
  assert.equal(r.body.authorizationChanged,false);
  assert.ok(!JSON.stringify(r.body).includes('fixture-owner'));
});
test('private register rejects anonymous, expired, revoked, MFA-less, stale-account and other-account requests', () => {
  for (const [result, code] of [
    [setup()(undefined),401], [setup()({...user,exp:1}),401], [setup(undefined,true)(user),401],
    [setup()({...user,mfa:false}),403], [setup()({...user,mfaVersion:0}),403],
    [setup()(user,'another@example.test'),409],
    [setup()({...user,id:'other'},'another@example.test'),404],
    [setup('')(user),404],
    [setup(JSON.stringify({...configured, token:'not-allowed'}))(user),404],
  ] as const) {
    assert.equal(result.status,code); assert.equal(result.headers['Cache-Control'],'private, no-store');
    assert.ok(!JSON.stringify(result.body).includes('SPENDABLE_ACTIVE'));
  }
});
test('client uses same origin/no-store and refuses account swap or unverified payloads', async () => {
  const payload = setup()(user).body;
  let current = true;
  const request = async (path:any, init:any) => {
    assert.equal(path,'/api/assets/historical-verification');
    assert.equal(init.credentials,'same-origin'); assert.equal(init.cache,'no-store'); assert.equal(init.redirect,'error');
    return new Response(JSON.stringify(payload));
  };
  assert.deepEqual(await readHistoricalEvidence({scopeEmail:email,isCurrent:()=>current,request}),configured.register);
  const stale = await readHistoricalEvidence({scopeEmail:email,isCurrent:()=>current,request:async (input,init)=>{current=false;return request(input,init);}});
  assert.equal(stale,null); current=true;
  assert.equal(await readHistoricalEvidence({scopeEmail:'another@example.test',isCurrent:()=>true,request:async()=>new Response(JSON.stringify(payload))}),null);
  assert.equal(await readHistoricalEvidence({scopeEmail:email,isCurrent:()=>true,request:async()=>new Response(JSON.stringify({...payload,spendability:'ACTIVE'}))}),null);
});
