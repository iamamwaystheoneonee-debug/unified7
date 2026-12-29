import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLocalContractCandidates, runContractPreviewBatches, readPreviewWallets } from './contract-preview-client';
const address = (n:number) => '0x'+n.toString(16).padStart(40,'0');
const email = 'owner@example.invalid';
const wallet = { walletId: 'wallet-1', address: address(10000), addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD' as const };
const contracts = Array.from({length:101},(_,i)=>address(i+1));
const reply = (batch:string[], status='SUCCESS') => ({status,walletId:wallet.walletId,address:wallet.address,addressEvidence:wallet.addressEvidence, chainId:1,
  coverage:{requested:batch.length,positive:0,zero:batch.length,unknown:0}, entries:batch.map(contractAddress=>({contractAddress,status:'ZERO',rawAmount:'0',decimals:null,formattedAmount:null,error:null})),
  spendability:'NOT_ASSERTED',balancesChanged:false,scope:'SUBMITTED_CONTRACTS_ONLY',tokenStandard:'UNVERIFIED',evidence:'CANDIDATE_RPC_READ_AT_BLOCK',
  block:{number:1,hash:'0x'+'ab'.repeat(32),timestamp:100},finality:'FINALIZED',observedAt:new Date().toISOString()});
test('local file parser deduplicates case, accepts only bounded address-only array or exact private manifest',()=>{
  const parsed = parseLocalContractCandidates(JSON.stringify({schema:'UNIFIED7_CONTRACT_CANDIDATES_V1',chainId:1,networkScope:'Ethereum probe candidates',contracts:[address(10),address(10).toUpperCase().replace('0X','0x')]}));
  assert.deepEqual(parsed,{chainId:1,contracts:[address(10)]});
  assert.deepEqual(parseLocalContractCandidates(JSON.stringify([address(1)])),{chainId:null,contracts:[address(1)]});
  for(const unexpected of [
    JSON.stringify({schema:'UNIFIED7_CONTRACT_CANDIDATES_V1',chainId:1,contracts:[address(1)],balance:50}),
    JSON.stringify([{contractAddress:address(1),balance:50}]),
    JSON.stringify([address(0)]),JSON.stringify([]),JSON.stringify(Array.from({length:2001},(_,i)=>address(i+1))),
    ' '.repeat(256*1024+1),JSON.stringify({schema:'UNIFIED7_CONTRACT_CANDIDATES_V1',chainId:5,contracts:[address(1)]}),
  ]) assert.throws(()=>parseLocalContractCandidates(unexpected));
});
test('wallet selector accepts only scoped original or explicit watch references in server response',async()=>{
  const call = async (_input:any,_init:any)=>new Response(JSON.stringify({success:true,source:'AUTHENTICATED_CONTRACT_PREVIEW_TARGETS',scopeEmail:email,contractPreviewTargets:[wallet]}));
  assert.deepEqual(await readPreviewWallets({scopeEmail:email,isCurrent:()=>true,request:call as typeof fetch}),[wallet]);
  assert.equal(await readPreviewWallets({scopeEmail:'wrong@example.invalid',isCurrent:()=>true,request:call as typeof fetch}),null);
  assert.equal(await readPreviewWallets({scopeEmail:email,isCurrent:()=>false,request:call as typeof fetch}),null);
});
test('batches sequentially, posts only selected ID and chain plus candidate addresses, and preserves all observed coverage',async()=>{
  const lengths:number[]=[]; let concurrent=0;const progress:number[]=[];
  const request=async (_:any,init:any)=> {
    concurrent++;assert.equal(concurrent,1);
    const body=JSON.parse(init.body);assert.deepEqual(Object.keys(body).sort(),['chainId','contracts','walletId']);
    assert.equal(body.walletId,wallet.walletId);assert.equal(body.chainId,1);assert.equal(init.headers['X-U7-Expected-Account'],email);
    lengths.push(body.contracts.length); await Promise.resolve();concurrent--;
    return new Response(JSON.stringify(reply(body.contracts)));
  };
  const result=await runContractPreviewBatches({scopeEmail:email,wallet,chainId:1,contracts,isCurrent:()=>true,request:request as typeof fetch,onProgress:r=>progress.push(r.checked)});
  assert.deepEqual(lengths,[50,50,1]);assert.deepEqual(progress,[50,100,101]);
  assert.equal(result.state,'complete');assert.equal(result.zero,101);assert.equal(result.unchecked,0);
});
test('HTTP rate limit or network partial stops, and unseen contracts remain unchecked',async()=>{
  let calls=0;
  const request=async (_:any,init:any)=> {
    calls++;if(calls===2)return new Response('{}',{status:429});
    const batch=JSON.parse(init.body).contracts;return new Response(JSON.stringify(reply(batch)));
  };
  const r=await runContractPreviewBatches({scopeEmail:email,wallet,chainId:1,contracts,isCurrent:()=>true,request:request as typeof fetch});
  assert.equal(calls,2);assert.equal(r.state,'stopped');assert.equal(r.checked,50);assert.equal(r.unchecked,51);assert.equal(r.reason,'RATE_LIMITED');
  calls=0;
  const partial=async (_:any,init:any)=> {calls++;const batch=JSON.parse(init.body).contracts;const res=reply(batch,'PARTIAL');res.entries[0]={...res.entries[0],status:'UNKNOWN',rawAmount:null,error:'BALANCE_READ_FAILED'} as any;res.coverage={requested:50,zero:49,unknown:1,positive:0};return new Response(JSON.stringify(res));};
  const p=await runContractPreviewBatches({scopeEmail:email,wallet,chainId:1,contracts,isCurrent:()=>true,request:partial as typeof fetch});
  assert.equal(calls,1);assert.equal(p.unknown,1);assert.equal(p.zero,49);assert.equal(p.unchecked,51);assert.equal(p.state,'stopped');
});
test('account switch during a batch discards prior results and sends no subsequent request',async()=>{
  let current=true,calls=0,progress=0;
  const request=async (_:any,init:any)=>{calls++;if(calls===2)current=false;return new Response(JSON.stringify(reply(JSON.parse(init.body).contracts)));};
  const r=await runContractPreviewBatches({scopeEmail:email,wallet,chainId:1,contracts,isCurrent:()=>current,request:request as typeof fetch,onProgress:()=>progress++});
  assert.equal(calls,2);assert.equal(progress,1);assert.equal(r.state,'stale');assert.equal(r.checked,0);assert.equal(r.positiveEntries.length,0);
});
test('mismatched wallet or candidate reply stops without counting invented zero',async()=>{
  const request=async (_:any,init:any)=>new Response(JSON.stringify({...reply(JSON.parse(init.body).contracts),address:address(33)}));
  const r=await runContractPreviewBatches({scopeEmail:email,wallet,chainId:1,contracts,isCurrent:()=>true,request:request as typeof fetch});
  assert.equal(r.state,'stopped');assert.equal(r.checked,0);assert.equal(r.unchecked,101);
});

test('deliberate continuation retains checked coverage, skips scanned candidates, and stops systemic failure', async () => {
  const firstRequest=async (_:any,init:any)=>{
    const batch=JSON.parse(init.body).contracts;
    const res=reply(batch,'PARTIAL');
    res.entries[0]={...res.entries[0],status:'UNKNOWN',rawAmount:null,error:'BALANCE_READ_FAILED'} as any;
    res.coverage={requested:50,zero:49,unknown:1,positive:0};
    return new Response(JSON.stringify(res));
  };
  const scope={scopeEmail:email,wallet,chainId:1 as const,contracts,isCurrent:()=>true};
  const previous=await runContractPreviewBatches({...scope,request:firstRequest as typeof fetch});
  assert.equal(previous.checked,50);assert.equal(previous.reason,'INCOMPLETE_RPC_BATCH');
  const seen:string[]=[];
  const resumeRequest=async (_:any,init:any)=>{const batch=JSON.parse(init.body).contracts;seen.push(...batch);return new Response(JSON.stringify(reply(batch)));};
  const resumed=await runContractPreviewBatches({...scope,request:resumeRequest as typeof fetch,resume:previous});
  assert.deepEqual(seen,contracts.slice(50));assert.equal(resumed.checked,101);assert.equal(resumed.zero,100);assert.equal(resumed.unknown,1);assert.equal(resumed.unchecked,0);assert.equal(resumed.state,'complete');
  const failedRequest=async (_:any,init:any)=>{const batch=JSON.parse(init.body).contracts;return new Response(JSON.stringify({...reply(batch,'FAILED'),block:null,coverage:{requested:50,positive:0,zero:0,unknown:50},entries:batch.map(contractAddress=>({contractAddress,status:'UNKNOWN',rawAmount:null,error:'RPC_SCAN_FAILED'}))}));};
  const failed=await runContractPreviewBatches({...scope,request:failedRequest as typeof fetch});
  assert.equal(failed.reason,'RPC_SCAN_FAILED');assert.equal(failed.checked,50);assert.equal(failed.unchecked,51);
});
