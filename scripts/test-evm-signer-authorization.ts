import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import * as vaultStorage from '../src/lib/vault-storage';

assert.equal(typeof (vaultStorage as any).verifyWalletSignerForExecution, 'function',
  'execution must expose the existing cryptographic signer-to-authority verification');

const authoritySigner = ethers.Wallet.createRandom();
const valid = await (vaultStorage as any).verifyWalletSignerForExecution(authoritySigner, {
  expectedAuthority: authoritySigner.address,
  connectedWalletAddress: authoritySigner.address
});
assert.equal(valid.signerAddress, authoritySigner.address);
assert.equal(valid.expectedAddress, authoritySigner.address);
assert.equal(valid.isValid, true);

await assert.rejects(
  () => (vaultStorage as any).verifyWalletSignerForExecution(authoritySigner, {
    expectedAuthority: ethers.Wallet.createRandom().address,
    connectedWalletAddress: authoritySigner.address,
    operationContext: 'UNIFIED7_SEND:1:ETH:0x0000000000000000000000000000000000000001:0.1'
  }),
  /SIGNER_AUTHORITY_MISMATCH/
);

await assert.rejects(
  () => (vaultStorage as any).verifyWalletSignerForExecution(authoritySigner, {
    expectedAuthority: authoritySigner.address,
    connectedWalletAddress: ethers.Wallet.createRandom().address,
    operationContext: 'UNIFIED7_SEND:1:ETH:0x0000000000000000000000000000000000000001:0.1'
  }),
  /CONNECTED_WALLET_MISMATCH/
);

console.log('PASS: transaction signer must cryptographically match both configured authority and selected connected wallet.');

// Exercise the actual generic wallet handler using synthetic signer/RPC receipts.
// No wallet key, browser session, RPC endpoint or transaction is used here.
const { readFileSync } = await import('node:fs');
const { fileURLToPath } = await import('node:url');
const walletSource = readFileSync(fileURLToPath(new URL('../src/components/BlockchainWalletComponent.tsx', import.meta.url)), 'utf8');
const handlerStart = walletSource.indexOf('  const handleSendTransaction = async (e: React.FormEvent) => {');
const handlerEnd = walletSource.indexOf('  const handleAvalanchePreflight', handlerStart);
assert(handlerStart >= 0 && handlerEnd > handlerStart);
const ts = await import('typescript');
const handler = ts.transpileModule(walletSource.slice(handlerStart, handlerEnd), { compilerOptions: {target: ts.ScriptTarget.ES2022} }).outputText;
const makeHandler = new Function('fixture', `const {recipientAddress,sendAmount,selectedNetwork,selectedToken,getResilientProvider,activeRpc,isBrowserWalletConnected,browserWalletAccount,window,ethers,walletAddress,clientPrivateKey,localStorage,COMMON_ERC20_TOKENS,userImportedTokens,setIsSending,setTxError,setTxSuccessHash,onTransactionSuccess,onAddTransaction,getTokenUnitPrice,fetchBlockchainBalances}=fixture; ${handler} return handleSendTransaction;`);
const from = '0x' + '11'.repeat(20);
const recipient = '0x' + '22'.repeat(20);
const tokenAddress = '0x' + '33'.repeat(20);
const different = '0x' + '44'.repeat(20);
const hash = '0x' + 'ab'.repeat(32);
const blockHash = '0x' + 'cd'.repeat(32);
const transferInterface = new ethers.Interface(['event Transfer(address indexed from, address indexed to, uint256 value)']);
const transferLog = (value: bigint) => ({address: tokenAddress, ...transferInterface.encodeEventLog(transferInterface.getEvent('Transfer')!, [from, recipient, value])});
const minedNative = { hash, blockHash, blockNumber: 42, chainId: 1n, from, to: recipient, value: ethers.parseEther('1'), data: '0x' };
async function runSendFixture({displayed=from, token=false, receipt, chainId=1, mined=minedNative}: {displayed?: string; token?: boolean; receipt: any; chainId?: number; mined?: any}) {
  const result = {submitted: 0, success: 0, error: ''};
  const transaction = { hash, wait: async () => receipt };
  const signer = {getAddress: async () => from, sendTransaction: async () => {result.submitted++; return transaction;}};
  const rpc = {getNetwork: async () => ({chainId: BigInt(chainId)}), getTransaction: async (requestedHash: string) => {assert.equal(requestedHash, hash); return mined;}};
  class BrowserProvider { getSigner = async () => signer; getNetwork = rpc.getNetwork; }
  class Contract { transfer = async () => {result.submitted++; return transaction;}; }
  const send = makeHandler({recipientAddress: recipient,sendAmount:'1',selectedNetwork:{chainId,name:'Synthetic fixture',symbol:'ETH'},selectedToken:token?'TOKEN':'ETH',getResilientProvider:async () => ({provider:rpc}),activeRpc:null,isBrowserWalletConnected:true,browserWalletAccount:from,window:{ethereum:{}},ethers:{...ethers,BrowserProvider,Contract},walletAddress:displayed,clientPrivateKey:null,localStorage:{getItem:()=>null},COMMON_ERC20_TOKENS:[{chainId,symbol:'TOKEN',address:tokenAddress,decimals:6}],userImportedTokens:[],setIsSending:()=>{},setTxError:(error:string|null)=>{result.error=error||'';},setTxSuccessHash:()=>{},onTransactionSuccess:()=>{result.success++;},onAddTransaction:()=>{},getTokenUnitPrice:()=>0,fetchBlockchainBalances:()=>{}});
  await send({preventDefault:()=>{}});
  return result;
}
const nativeReceipt = {hash,blockHash,blockNumber:42,status:1,from,to:recipient,logs:[]};
const tokenReceipt = {...nativeReceipt,to:tokenAddress,logs:[transferLog(1_000_000n)]};
const wrongSigner = await runSendFixture({displayed:different,receipt:nativeReceipt});
assert.equal(wrongSigner.submitted,0,'Generic send must never submit using a signer different from the displayed wallet');
assert.match(wrongSigner.error,/displayed wallet/i);
for (const candidate of [null,{...nativeReceipt,status:0},{...nativeReceipt,hash:blockHash},{...nativeReceipt,to:different},{...nativeReceipt,from:different}]) {
  const rejected = await runSendFixture({receipt:candidate});
  assert.equal(rejected.success,0,'A missing, unsuccessful or mismatched native receipt must not report success');
}
for (const candidate of [null, {...minedNative, value: 1n}, {...minedNative, data: '0x12'}, {...minedNative, chainId: 10n}, {...minedNative, hash: blockHash}, {...minedNative, blockHash: hash}, {...minedNative, blockNumber: null}, {...minedNative, from: different}, {...minedNative, to: different}]) {
  const rejected = await runSendFixture({receipt:nativeReceipt,mined:candidate});
  assert.equal(rejected.success,0,'Native success requires exact mined value, empty data, chain, block, hash, sender and recipient');
  assert(rejected.error.includes(hash), 'Post-submission verification failure retains the transaction hash');
  assert.match(rejected.error,/check.*chain.*before retrying/i);
}
assert.equal((await runSendFixture({receipt:nativeReceipt})).success,1,'Matching mined native transaction and receipt should report success');
for (const candidate of [{...tokenReceipt,logs:[]},{...tokenReceipt,logs:[transferLog(2_000_000n)]}]) {
  assert.equal((await runSendFixture({token:true,receipt:candidate})).success,0,'ERC-20 success requires the exact token transfer event');
}
assert.equal((await runSendFixture({token:true,receipt:tokenReceipt})).success,1,'A matching token receipt should report success');
assert.equal((await runSendFixture({chainId:43114,receipt:nativeReceipt})).submitted,0,'Avalanche remains behind its existing preflight gate');
console.log('PASS: generic EVM send checks displayed signer and mined receipts without widening supported networks.');
