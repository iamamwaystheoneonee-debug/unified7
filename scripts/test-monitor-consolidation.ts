// Run offline with npx tsx scripts/test-monitor-consolidation.ts
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Interface, type Provider } from 'ethers';
import { ETHEREUM_USDC } from '../src/lib/native-usdc-receipt.js';
import { inspect, observeDirectory, parseIntent, type Intent } from './monitor-consolidation.js';

const i: Intent = {
  chainId:1, hash:'0x'+'11'.repeat(32), from:'0x'+'12'.repeat(20), to:'0x'+'34'.repeat(20),
  asset:'ETH', nonce:5, amountRaw:'123', startBlock:7,
};
const blockHash = '0x'+'22'.repeat(32);
const tx = {...i, chainId:1n, blockNumber:10, blockHash, value:123n, data:'0x'};
const receipt = {...tx, status:1, logs:[], confirmations:async () => 3, gasUsed:21000n, gasPrice:9n};
const rpc = {
  getNetwork:async () => ({chainId:1n}),
  getTransaction:async () => tx, getTransactionReceipt:async () => receipt,
  getBlockNumber:async () => 12,
  getBlock:async (n: number|string) => ({number:n === 'finalized' ? 10 : n, hash:blockHash}),
  getTransactionCount:async () => 5,
};
const provider = (changes = {}) => ({...rpc,...changes}) as unknown as Provider;
const observe = (changes = {}) => inspect(provider(changes), i);
const noReceipt = {getTransactionReceipt:async () => null};
const absent = {...noReceipt,getTransaction:async () => null};
const consumed = {...absent,getTransactionCount:async (_from:string, n:number) => n < 10 ? 5 : 6};
const replacement = '0x'+'ab'.repeat(32);

async function run() {
  assert.throws(() => parseIntent({...i, to:i.from}));
  assert.throws(() => parseIntent({...i, amountRaw:'0'}));
  assert.throws(() => parseIntent({...i, unexpected:true} as Intent));
  await assert.rejects(observe({getNetwork:async () => ({chainId:137n})}), /WRONG_CHAIN/);
  const settled = await observe();
  assert.equal(settled.state, 'FINALIZED');
  assert.equal('feeWei' in settled && settled.feeWei, '189000');
  assert.equal('confirmations' in settled && settled.confirmations, 3);
  for (const patch of [{value:124n},{from:i.to},{nonce:6},{chainId:10n},{data:'0x00'},{to:i.from}]) {
    assert.equal((await observe({getTransaction:async () => ({...tx,...patch})})).state,'INTENT_MISMATCH');
  }
  assert.equal((await observe({getBlock:async () => null})).state,'REORG_OR_INCONSISTENT');
  assert.equal((await observe({getBlockNumber:async () => 10})).state,'MINED_UNFINALIZED');
  assert.equal((await observe({getTransactionReceipt:async () => ({...receipt,status:0})})).state,'FINALIZED_REVERT');
  assert.equal((await observe(absent)).state,'UNKNOWN_OR_DROPPED');
  assert.equal((await observe({...noReceipt,getTransaction:async () => ({...tx,blockHash:null})})).state,'PENDING_AT_PROVIDER');
  assert.equal((await observe(consumed)).state,'NONCE_CONSUMED_UNRESOLVED');
  const result = await observe({...consumed,getBlock:async (n:number) => ({
    number:n, hash:blockHash, prefetchedTransactions:n === 10 ? [{...tx,hash:replacement}] : [],
  })});
  assert.equal(result.state,'REPLACEMENT_OBSERVED');
  assert.equal('replacementHash' in result && result.replacementHash,replacement);

  const abi = new Interface(['function transfer(address,uint256)','event Transfer(address indexed from,address indexed to,uint256 value)']);
  const tokenTx = {...tx,to:ETHEREUM_USDC,value:0n,data:abi.encodeFunctionData('transfer',[i.to,123n])};
  const log = {...abi.encodeEventLog(abi.getEvent('Transfer')!,[i.from,i.to,123n]),
    transactionHash:i.hash,blockHash,address:ETHEREUM_USDC,index:1,removed:false};
  const tokenCheck = (logs:unknown[]) => inspect(provider({
    getTransaction:async () => tokenTx,
    getTransactionReceipt:async () => ({...receipt,to:ETHEREUM_USDC,logs}),
  }),{...i,asset:'USDC'});
  assert.equal((await tokenCheck([log])).state,'FINALIZED');
  for (const logs of [[],[log,log],[{...log,removed:true}],[{...log,address:i.from}],[{...log,data:'0x'}]]) {
    assert.equal((await tokenCheck(logs)).state,'UNVERIFIED_TRANSFER_EVENT');
  }

  const dir = mkdtempSync(join(tmpdir(),'receipt-'));
  try {
    const path = join(dir,'intents.jsonl');
    const journal = join(dir,'observations.jsonl');
    writeFileSync(path,JSON.stringify(i)+'\n',{mode:0o600});
    await observeDirectory(provider(absent),dir);
    await observeDirectory(provider(),dir);
    const states = readFileSync(journal,'utf8').trim().split('\n').map(line => JSON.parse(line).state);
    assert.deepEqual(states,['UNKNOWN_OR_DROPPED','FINALIZED']);
    assert.equal(statSync(journal).mode & 0o077,0);
    chmodSync(path,0o644);
    await assert.rejects(observeDirectory(provider(),dir),/PRIVATE_PATH_REQUIRED/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
  console.log('Receipt observation tests passed');
}

run().catch(error => {console.error(error); process.exitCode = 1;});
