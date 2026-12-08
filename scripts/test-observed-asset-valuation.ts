import assert from 'node:assert/strict';
import { valueObservedPortfolio } from '../src/lib/observed-asset-valuation';
import { marketPriceIdentity } from '../src/lib/observed-asset-pricing';
import type { UnifiedAssetObservation, UnifiedAssetSnapshot } from '../src/lib/unified-asset-registry';

async function main() {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const observedAt = new Date(now).toISOString();
  const base: UnifiedAssetObservation = {
    id:'eth',source:'ONCHAIN_RPC',network:'Ethereum',chainId:1,walletRecordId:'fixture',
    address:'0x0000000000000000000000000000000000000001',symbol:'ETH',contractAddress:null,
    decimals:18,amount:'2',observedAt,blockNumber:1,blockHash:null,evidence:'fixture',
    addressEvidence:'AUTHENTICATED_USER_WALLET_RECORD',spendability:'NOT_ASSERTED'
  };
  const token = {...base,id:'token',contractAddress:'0x0000000000000000000000000000000000000002'};
  const ledger = {...base,id:'ledger',source:'INTERNAL_LEDGER' as const};
  const stale = {...base,id:'stale',observedAt:new Date(now-3600000).toISOString()};
  const snapshot: UnifiedAssetSnapshot = {
    generatedAt:observedAt,observations:[base,base,token,ledger,stale],networks:[],
    sourceCounts:{ONCHAIN_RPC:4,INTERNAL_LEDGER:1,IMPORTED_REGISTRY:0,PROVIDER_API:0},
    valuation:{status:'UNAVAILABLE',currency:'USD',total:null},ownership:'NOT_ASSERTED',spendability:'NOT_ASSERTED'
  };
  const mock: typeof fetch = async input => new Response(JSON.stringify(String(input).includes('ids=ethereum')
    ? {ethereum:{usd:100,cad:140,last_updated_at:now/1000}} : {}),{status:200});
  const result = await valueObservedPortfolio(snapshot,undefined,mock,now);
  assert.equal(result.totalUsd,200);
  assert.equal(result.totalCad,280);
  assert.equal(result.status,'PARTIAL');
  assert.equal(result.rows.length,1);
  assert.equal(result.excluded.length,3);
  assert.equal(marketPriceIdentity({...base,chainId:11155111}),null);
  assert.equal(marketPriceIdentity({...base,chainId:null,network:'Solana devnet',symbol:'SOL'}),null);
  assert.equal(marketPriceIdentity(ledger),null);
  const unavailable = await valueObservedPortfolio(snapshot,undefined,async()=>new Response('',{status:429}),now);
  assert.equal(unavailable.totalUsd,null);
  assert.equal(unavailable.status,'UNAVAILABLE');
  console.log('Observed valuation regression checks passed');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
