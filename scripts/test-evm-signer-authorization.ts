import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import * as vaultStorage from '../src/lib/vault-storage';
import { quoteEvmTransfer, requireReviewedEvmQuote, type EvmTransferIntent } from '../src/lib/evm-transfer-quote';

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
// New identity navigation cannot create, reveal, replace, or persist a key.
const appSource = readFileSync(fileURLToPath(new URL('../src/App.tsx', import.meta.url)), 'utf8');
assert(!/localStorage\.setItem\(['"]web3_active_private_key['"]/.test(walletSource));
assert(!walletSource.includes('Wallet.createRandom('));
assert(!walletSource.includes('handleGenerateNewKeypair'));
assert(walletSource.includes("localStorage.getItem('web3_active_private_key')"));
assert(walletSource.includes('setClientPrivateKey(e.target.value)'));
assert(walletSource.includes('disabled={!onOpenIndependentVault}'));
assert(appSource.includes("onOpenIndependentVault={() => { if (startupScopeCurrent()) setCurrentTab('vault'); }}"));
assert(appSource.includes("currentTab === 'vault' || currentTab === 'proof'"));
const navigationSource = walletSource.match(/const handleOpenIndependentVault = \(\) => onOpenIndependentVault\?\.\(\);/);
assert(navigationSource);
let navCount = 0;
const makeNavigation = new Function('onOpenIndependentVault', navigationSource[0] + ' return handleOpenIndependentVault;');
makeNavigation(() => { navCount++; })();
makeNavigation(undefined)();
assert.equal(navCount, 1);
console.log('PASS: independent identity action only navigates to the encrypted vault interface; existing local signer read/import is preserved.');
const handlerStart = walletSource.indexOf('  const handleSendTransaction = async (e: React.FormEvent) => {');
const handlerEnd = walletSource.indexOf('  const handleAvalanchePreflight', handlerStart);
assert(handlerStart >= 0 && handlerEnd > handlerStart);
const ts = await import('typescript');
const handler = ts.transpileModule(walletSource.slice(handlerStart, handlerEnd), { compilerOptions: {target: ts.ScriptTarget.ES2022} }).outputText;
const makeHandler = new Function('fixture', `const {recipientAddress,sendAmount,selectedNetwork,selectedToken,getResilientProvider,activeRpc,isBrowserWalletConnected,browserWalletAccount,window,ethers,walletAddress,clientPrivateKey,localStorage,COMMON_ERC20_TOKENS,userImportedTokens,setIsSending,setTxError,setTxSuccessHash,onTransactionSuccess,onAddTransaction,getTokenUnitPrice,fetchBlockchainBalances,sendIntent,reviewedFee,sendDraftKey,sendDraftRef,sendMounted,sendInFlight,sendQuoteDraftRef,setSendQuote,quoteEvmTransfer,requireReviewedEvmQuote,extraL2FeePossible,l2AcknowledgedQuoteRef,localKeyGeneration,localKeyStorageBound,localKeyInitialPropBound,initialKeyPropRef}=fixture; ${handler} return handleSendTransaction;`);
const from = '0x' + '11'.repeat(20);
const recipient = '0x' + '22'.repeat(20);
const tokenAddress = '0x' + '33'.repeat(20);
const different = '0x' + '44'.repeat(20);
const hash = '0x' + 'ab'.repeat(32);
const blockHash = '0x' + 'cd'.repeat(32);
const transferInterface = new ethers.Interface(['event Transfer(address indexed from, address indexed to, uint256 value)']);
const transferLog = (value: bigint) => ({address: tokenAddress, ...transferInterface.encodeEventLog(transferInterface.getEvent('Transfer')!, [from, recipient, value])});
const minedNative = { hash, blockHash, blockNumber: 42, chainId: 1n, from, to: recipient, value: ethers.parseEther('1'), data: '0x' };
const quoteAbi = new ethers.Interface(['function decimals() view returns (uint8)','function balanceOf(address) view returns (uint256)']);
function mockQuoteRpc(chainId = 1, fee = 2n, balance = ethers.parseEther('100')) {
  return {
    getNetwork: async () => ({chainId:BigInt(chainId)}),
    getBalance: async () => balance,
    getFeeData: async () => ({gasPrice:fee,maxFeePerGas:fee,maxPriorityFeePerGas:1n}),
    getCode: async () => '0x01',
    call: async (req:any) => req.data === quoteAbi.encodeFunctionData('decimals')
      ? quoteAbi.encodeFunctionResult('decimals',[6]) : quoteAbi.encodeFunctionResult('balanceOf',[100_000_000n]),
    estimateGas: async (req:any) => req.to === recipient ? 21000n : 65000n
  };
}
async function reviewFixture(intent:EvmTransferIntent, fee=2n) {
  return quoteEvmTransfer(mockQuoteRpc(intent.chainId,fee) as any,intent);
}
async function runSendFixture({displayed=from, token=false, receipt, chainId=1, mined=minedNative, liveFee=2n, stale=false, draftChanged=false, concurrent=false,ackL2=false,expireDuringAccountCheck=false,local=false,localRevoked=false,legacyRemoved=false}: {displayed?: string; token?: boolean; receipt: any; chainId?: number; mined?: any; liveFee?:bigint; stale?:boolean; draftChanged?:boolean; concurrent?:boolean;ackL2?:boolean;expireDuringAccountCheck?:boolean;local?:boolean;localRevoked?:boolean;legacyRemoved?:boolean}) {
  const result = {submitted: 0, success: 0, error: ''};
  const transaction = { hash, wait: async () => receipt };
  const localKeyGeneration={current:1}, localKeyStorageBound={current:legacyRemoved}, localKeyInitialPropBound={current:false}, initialKeyPropRef={current:undefined};
  const localFixtureKey='synthetic local fixture';
  let storedKey:string|null=localFixtureKey;
  const signer = {getAddress: async () => from, sendTransaction: async (tx:any) => {assert.equal(tx.chainId,BigInt(chainId));result.submitted++; return transaction;}};
  const rpc = {...mockQuoteRpc(chainId,liveFee), estimateGas:async(req:any)=>{if(localRevoked) localKeyGeneration.current++; if(legacyRemoved) storedKey=null; return mockQuoteRpc(chainId,liveFee).estimateGas(req);}, getTransaction: async (requestedHash: string) => {assert.equal(requestedHash, hash); return mined;}};
  class BrowserProvider { getSigner = async () => signer; getNetwork = rpc.getNetwork; }
  class Contract { transfer = async (_recipient:any,_amount:any,overrides:any) => {assert.equal(overrides.chainId,BigInt(chainId));result.submitted++; return transaction;}; }
  class LocalWallet { address=from; getAddress=signer.getAddress; sendTransaction=signer.sendTransaction; }
  const sendIntent:EvmTransferIntent={chainId,from:displayed,recipient,amount:'1',token:token?{address:tokenAddress,decimals:6}:null};
  const reviewedFee=await reviewFixture(sendIntent); if(stale) reviewedFee.expiresAt=0;
  const extraL2FeePossible=[10,8453,42161].includes(chainId);
  const send = makeHandler({extraL2FeePossible,l2AcknowledgedQuoteRef:{current:ackL2?reviewedFee:null},localKeyGeneration,localKeyStorageBound,localKeyInitialPropBound,initialKeyPropRef,sendIntent,reviewedFee,sendDraftKey:'fixture',sendDraftRef:{current:draftChanged?'changed':'fixture'},sendMounted:{current:true},sendInFlight:{current:false},sendQuoteDraftRef:{current:'fixture'},setSendQuote:()=>{},quoteEvmTransfer,requireReviewedEvmQuote,recipientAddress: recipient,sendAmount:'1',selectedNetwork:{chainId,name:'Synthetic fixture',symbol:'ETH'},selectedToken:token?'TOKEN':'ETH',getResilientProvider:async () => ({provider:rpc}),activeRpc:null,isBrowserWalletConnected:!local,browserWalletAccount:local?null:from,window:{ethereum:{request:async({method}:any)=>{if(expireDuringAccountCheck) reviewedFee.expiresAt=0;return method==='eth_accounts'?[from]:'0x'+chainId.toString(16);}}},ethers:{...ethers,BrowserProvider,Contract,Wallet:LocalWallet},walletAddress:displayed,clientPrivateKey:local?localFixtureKey:null,localStorage:{getItem:()=>storedKey},COMMON_ERC20_TOKENS:[{chainId,symbol:'TOKEN',address:tokenAddress,decimals:6}],userImportedTokens:[],setIsSending:()=>{},setTxError:(error:string|null)=>{result.error=error||'';},setTxSuccessHash:()=>{},onTransactionSuccess:()=>{result.success++;},onAddTransaction:()=>{},getTokenUnitPrice:()=>0,fetchBlockchainBalances:()=>{}});
  if(concurrent) await Promise.all([send({preventDefault:()=>{}}),send({preventDefault:()=>{}})]);
  else await send({preventDefault:()=>{}});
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
assert.equal((await runSendFixture({receipt:nativeReceipt, concurrent:true})).submitted,1,'Concurrent clicks submit at most once');
assert.equal((await runSendFixture({receipt:nativeReceipt})).success,1,'Matching mined native transaction and receipt should report success');
for (const candidate of [{...tokenReceipt,logs:[]},{...tokenReceipt,logs:[transferLog(2_000_000n)]}]) {
  assert.equal((await runSendFixture({token:true,receipt:candidate})).success,0,'ERC-20 success requires the exact token transfer event');
}
assert.equal((await runSendFixture({token:true,receipt:tokenReceipt})).success,1,'A matching token receipt should report success');
assert.equal((await runSendFixture({chainId:43114,receipt:nativeReceipt})).submitted,0,'Avalanche remains behind its existing preflight gate');
for (const options of [{liveFee:3n},{stale:true},{draftChanged:true},{expireDuringAccountCheck:true},{local:true,localRevoked:true},{local:true,legacyRemoved:true},{chainId:10}]) assert.equal((await runSendFixture({receipt:nativeReceipt,...options})).submitted,0,'No submission after increased/stale quote, authorization removal, or missing L2 acknowledgement');
assert.equal((await runSendFixture({receipt:nativeReceipt,local:true})).submitted,1,'Unchanged explicit local signer still submits');
assert.equal((await runSendFixture({receipt:{...nativeReceipt},chainId:10,ackL2:true,mined:{...minedNative,chainId:10n}})).success,1,'Explicitly acknowledged L2 execution fee preserves existing exact receipt flow');
console.log('PASS: generic EVM send checks displayed signer and mined receipts without widening supported networks.');

// Exercise the original local-vault handler using synthetic provider, signer and
// receipt objects. The derivation function is stubbed; no vault/key is opened,
// decrypted or used, and no blockchain calls are made.
const vaultSource = readFileSync(fileURLToPath(new URL('../src/components/VaultSecurityPanel.tsx', import.meta.url)), 'utf8');
const vaultStart = vaultSource.indexOf('  const handleConfirmVaultSend = async () => {');
const vaultEnd = vaultSource.indexOf('  // Register only the public address', vaultStart);
assert(vaultStart >= 0 && vaultEnd > vaultStart);
const vaultHandler = ts.transpileModule(vaultSource.slice(vaultStart, vaultEnd), {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const makeVaultHandler = new Function('fixture', `const {vaultSendReview,decryptedSecrets,selectedVault,currentScopedSelection,setVaultSendReview,setIsVaultSendPending,setError,setSuccessMessage,setTxHash,ethers,requireCurrentScope,STANDARD_HD_DERIVATION_PATH,createDeterministicSigner,setVaultSendAmount,fetchLiveBalances,vaultSendDraftRef,mounted,vaultSendInFlight,vaultUnlockGeneration,makeVaultIntent,quoteEvmTransfer,requireReviewedEvmQuote,CANONICAL_VAULT_USDC}=fixture; ${vaultHandler} return handleConfirmVaultSend;`);
const canonicalUsdc = ethers.getAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48');
const vaultTokenLog = (value: bigint) => ({address:canonicalUsdc,...transferInterface.encodeEventLog(transferInterface.getEvent('Transfer')!, [from,recipient,value])});
const vaultTokenReceipt = {...nativeReceipt,to:canonicalUsdc,logs:[vaultTokenLog(1_000_000n)]};
async function runVaultFixture({asset='ETH',receipt, mined=minedNative, scope=true, signerAddress=from, scopeAfterRead=true,liveFee=2n,stale=false,draftChanged=false,concurrent=false,lockDuringQuote=false}: {asset?:'ETH'|'USDC';receipt:any;mined?:any;scope?:boolean;signerAddress?:string;scopeAfterRead?:boolean;liveFee?:bigint;stale?:boolean;draftChanged?:boolean;concurrent?:boolean;lockDuringQuote?:boolean}) {
  const result = {submitted:0,confirmed:false,error:'',hash:'',refreshed:0};
  let selectionCurrent=scope;
  const transaction={hash,wait:async()=>receipt};
  const vaultUnlockGeneration={current:1};
  const submit=async(tx:any)=>{assert.equal(tx.chainId,1n);result.submitted++;return transaction;};
  class JsonRpcProvider {
    getNetwork=async()=>({chainId:1n});
    getFeeData=mockQuoteRpc(1,liveFee).getFeeData;
    call=mockQuoteRpc().call;
    estimateGas=async()=>{if(lockDuringQuote) vaultUnlockGeneration.current+=2; return 21000n;};
    getBalance=async()=>ethers.parseEther('100');
    getCode=async()=>'0x01';
    getTransaction=async(requestedHash:string)=>{assert.equal(requestedHash,hash);selectionCurrent=scopeAfterRead;return mined;};
  }
  class Contract {
    decimals=async()=>6n;
    balanceOf=async()=>100_000_000n;
    transfer=async(_recipient:any,_amount:any,overrides:any)=>submit(overrides);
  }
  const makeVaultIntent=(asset:'ETH'|'USDC',from:string,recipient:string,amount:string):EvmTransferIntent=>({chainId:1,from,recipient,amount,token:asset==='USDC'?{address:canonicalUsdc,decimals:6}:null});
  const quote=await reviewFixture(makeVaultIntent(asset,from,recipient,'1')); if(stale) quote.expiresAt=0;
  const execute = makeVaultHandler({vaultSendDraftRef:{current:draftChanged?'changed':'fixture'},mounted:{current:true},vaultSendInFlight:{current:false},vaultUnlockGeneration,makeVaultIntent,quoteEvmTransfer,requireReviewedEvmQuote,CANONICAL_VAULT_USDC:canonicalUsdc,vaultSendReview:{asset,amount:'1',recipient,draftKey:'fixture',unlockGeneration:1,quote},decryptedSecrets:{privateKey:'non-secret synthetic fixture'},selectedVault:{address:from},currentScopedSelection:()=>selectionCurrent,setVaultSendReview:()=>{},setIsVaultSendPending:()=>{},setError:(error:string|null)=>{result.error=error||'';},setSuccessMessage:(message:string|null)=>{result.confirmed=Boolean(message?.startsWith('Confirmed on Ethereum'));},setTxHash:(next:string|null)=>{result.hash=next||'';},ethers:{...ethers,JsonRpcProvider,Contract},requireCurrentScope:()=>{assert(selectionCurrent);},STANDARD_HD_DERIVATION_PATH:'fixture',createDeterministicSigner:()=>({getAddress:async()=>signerAddress,sendTransaction:submit}),setVaultSendAmount:()=>{},fetchLiveBalances:async()=>{result.refreshed++;}});
  if(concurrent) await Promise.all([execute(),execute()]); else await execute();
  return result;
}
for (const candidate of [null,{...nativeReceipt,status:0},{...nativeReceipt,hash:blockHash},{...nativeReceipt,from:different},{...nativeReceipt,to:different},{...nativeReceipt,blockHash:'invalid'},{...nativeReceipt,blockNumber:null}]) {
  const rejected=await runVaultFixture({receipt:candidate});
  assert.equal(rejected.confirmed,false,'Original vault must not confirm an unsuccessful or mismatched native receipt');
  assert.equal(rejected.refreshed,0);
  assert.equal(rejected.hash,hash);
}
for (const candidate of [null,{...minedNative,value:1n},{...minedNative,data:'0x12'},{...minedNative,chainId:10n},{...minedNative,hash:blockHash},{...minedNative,blockHash:hash},{...minedNative,blockNumber:null},{...minedNative,from:different},{...minedNative,to:different}]) {
  const rejected=await runVaultFixture({receipt:nativeReceipt,mined:candidate});
  assert.equal(rejected.confirmed,false,'Original vault native transfer requires exact mined value/data/chain/block/hash/sender/recipient');
  assert.equal(rejected.refreshed,0);
  assert.equal(rejected.hash,hash);
  assert.match(rejected.error,/check.*chain.*before retrying/i);
}
assert.equal((await runVaultFixture({receipt:nativeReceipt,concurrent:true})).submitted,1,'Concurrent vault clicks submit at most once');
const acceptedVaultNative=await runVaultFixture({receipt:nativeReceipt});
assert.equal(acceptedVaultNative.confirmed,true);
assert.equal(acceptedVaultNative.refreshed,1);
for (const candidate of [{...vaultTokenReceipt,hash:blockHash},{...vaultTokenReceipt,from:different},{...vaultTokenReceipt,to:different},{...vaultTokenReceipt,blockHash:'invalid'},{...vaultTokenReceipt,logs:[]},{...vaultTokenReceipt,logs:[vaultTokenLog(2_000_000n)]},{...vaultTokenReceipt,logs:[{...vaultTokenLog(1_000_000n),address:tokenAddress}]}]) {
  assert.equal((await runVaultFixture({asset:'USDC',receipt:candidate})).confirmed,false,'USDC must have matching receipt identity and exact canonical token event');
}
assert.equal((await runVaultFixture({asset:'USDC',receipt:vaultTokenReceipt})).confirmed,true);
assert.equal((await runVaultFixture({receipt:nativeReceipt,scope:false})).submitted,0);
assert.equal((await runVaultFixture({receipt:nativeReceipt,signerAddress:different})).submitted,0);
assert.equal((await runVaultFixture({receipt:nativeReceipt,scopeAfterRead:false})).confirmed,false,'Scope changes during chain readback must not be reported to a different selected vault');
for(const options of [{liveFee:3n},{stale:true},{draftChanged:true},{lockDuringQuote:true}]) assert.equal((await runVaultFixture({receipt:nativeReceipt,...options})).submitted,0,'Original vault never submits stale, changed or costlier fee reviews');
const nativeIntent:EvmTransferIntent={chainId:1,from,recipient,amount:'1',token:null};
const nativeQuote=await reviewFixture(nativeIntent);
assert.equal(nativeQuote.nativeTotalWei,ethers.parseEther('1')+42_000n);
const tokenIntent:EvmTransferIntent={...nativeIntent,token:{address:tokenAddress,decimals:6}};
const tokenQuote=await reviewFixture(tokenIntent);
assert.equal(tokenQuote.amountRaw,1_000_000n); assert.equal(tokenQuote.nativeTotalWei,130_000n);
assert.throws(()=>requireReviewedEvmQuote(tokenQuote,tokenQuote,{...tokenIntent,token:{address:different,decimals:6}}),/changed/);
assert.throws(()=>requireReviewedEvmQuote(nativeQuote,nativeQuote,{...nativeIntent,recipient:different}),/changed/);
assert.throws(()=>requireReviewedEvmQuote(nativeQuote,nativeQuote,{...nativeIntent,chainId:137}),/changed/);
assert.throws(()=>requireReviewedEvmQuote(nativeQuote,nativeQuote,{...nativeIntent,amount:'1.01'}),/changed/);
assert.throws(()=>requireReviewedEvmQuote(nativeQuote,nativeQuote,{...nativeIntent,from:different}),/changed/);
await assert.rejects(()=>quoteEvmTransfer(mockQuoteRpc(137) as any,nativeIntent),/network mismatch/);
await assert.rejects(()=>quoteEvmTransfer({...mockQuoteRpc(),getFeeData:async()=>({gasPrice:null,maxFeePerGas:null,maxPriorityFeePerGas:null})} as any,nativeIntent),/unavailable/);
const feeInsufficient=await quoteEvmTransfer(mockQuoteRpc(1,2n,ethers.parseEther('1')) as any,nativeIntent);
assert.equal(feeInsufficient.sufficient,false); assert.throws(()=>requireReviewedEvmQuote(nativeQuote,feeInsufficient,nativeIntent),/Insufficient/);
await assert.rejects(()=>quoteEvmTransfer(mockQuoteRpc() as any,{...tokenIntent,token:{address:tokenAddress,decimals:18}}),/decimals changed/);
console.log('PASS: unsigned fee review uses exact native/contract identity, blocks missing fees and insufficient gas, and rejects stale or increased quotes before signing.');
console.log('PASS: original local-vault ETH and USDC confirmations require exact mined settlement and preserve existing scope.');
