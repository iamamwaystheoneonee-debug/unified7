/** Browser-local input validation and bounded read-only preview batches. */
export const PREVIEW_CHAINS = {1:'Ethereum',10:'Optimism',56:'BNB Smart Chain',137:'Polygon',42161:'Arbitrum One',8453:'Base',43114:'Avalanche C-Chain'} as const;
export const MAX_PREVIEW_FILE_BYTES = 256 * 1024;
export const MAX_PREVIEW_CANDIDATES = 2000;
export type PreviewChain = keyof typeof PREVIEW_CHAINS;
export type PreviewWallet = { walletId:string; address:string; addressEvidence:'AUTHENTICATED_USER_WALLET_RECORD'|'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED' };
const address = (value:unknown) => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value) ? value.toLowerCase() : null;
const validChain = (value:unknown):value is PreviewChain => typeof value ==='number' && Object.hasOwn(PREVIEW_CHAINS,value);
const email = (value:unknown) => typeof value ==='string' ? value.trim().toLowerCase() : '';
function parseAddresses(input:unknown):string[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_PREVIEW_CANDIDATES) throw Error('INVALID_CANDIDATE_LIST');
  const contracts = input.map(address);
  if (contracts.some(v=>v===null)) throw Error('INVALID_CANDIDATE_LIST');
  return [...new Set(contracts as string[])];
}
export function parseLocalContractCandidates(raw:string):{chainId:PreviewChain|null;contracts:string[]} {
  if (typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_PREVIEW_FILE_BYTES) throw Error('FILE_TOO_LARGE');
  const data=JSON.parse(raw);
  if(Array.isArray(data))return {chainId:null, contracts:parseAddresses(data)};
  if(!data||typeof data!=='object'||data.schema!=='UNIFIED7_CONTRACT_CANDIDATES_V1'||!validChain(data.chainId)||
    Object.keys(data).some(key=>!['schema','chainId','networkScope','contracts'].includes(key))||
    (data.networkScope!==undefined&&(typeof data.networkScope!=='string'||data.networkScope.length>500)))throw Error('INVALID_CANDIDATE_MANIFEST');
  return {chainId:data.chainId, contracts:parseAddresses(data.contracts)};
}
type Scope={scopeEmail:string;isCurrent:()=>boolean;request:typeof fetch;signal?:AbortSignal};
function validatedWallet(value:any):PreviewWallet|null {
  if(!value||typeof value.walletId!=='string'||!value.walletId.trim()||value.walletId.length>160||!address(value.address)||
    !['AUTHENTICATED_USER_WALLET_RECORD','USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'].includes(value.addressEvidence))return null;
  return {walletId:value.walletId,address:address(value.address)!,addressEvidence:value.addressEvidence};
}
function current(scope:Scope){return !scope.signal?.aborted&&scope.isCurrent();}
export async function readPreviewWallets(scope:Scope):Promise<PreviewWallet[]|null> {
  if(!current(scope)||!email(scope.scopeEmail))return null;
  try {
    const res=await scope.request('/api/assets/contract-preview/targets',{credentials:'include',cache:'no-store',redirect:'error',signal:scope.signal,headers:{Accept:'application/json','X-U7-Expected-Account':email(scope.scopeEmail)}});
    if(!res.ok||!current(scope))return null;
    const payload=await res.json();
    if(!current(scope)||payload?.success!==true||payload.source!=='AUTHENTICATED_CONTRACT_PREVIEW_TARGETS'||
      email(payload.scopeEmail)!==email(scope.scopeEmail)||!Array.isArray(payload.contractPreviewTargets))return null;
    const rows=payload.contractPreviewTargets.map(validatedWallet);
    if(rows.some(r=>!r)||new Set(rows.map(r=>r.walletId)).size!==rows.length)return null;
    return rows;
  } catch {return null;}
}
type PositiveEntry={contractAddress:string; rawAmount:string; formattedAmount:string|null; blockNumber:number};
export type PreviewProgress={state:'running'|'complete'|'stopped'|'stale';checked:number;positive:number;zero:number;unknown:number;unchecked:number;reason:string|null;positiveEntries:PositiveEntry[];blocks:number[]};
type BatchScope=Scope&{wallet:PreviewWallet;chainId:PreviewChain;contracts:string[];resume?:PreviewProgress;onProgress?:(p:PreviewProgress)=>void};
const isUint=(x:unknown):x is string=>typeof x==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(x);
const batchResult=(payload:any, batch:string[], wallet:PreviewWallet, chainId:PreviewChain)=>{
  if(!payload||!['SUCCESS','PARTIAL','FAILED'].includes(payload.status)||payload.walletId!==wallet.walletId||
    address(payload.address)!==wallet.address||payload.addressEvidence!==wallet.addressEvidence||payload.chainId!==chainId||
    payload.spendability!=='NOT_ASSERTED'||payload.balancesChanged!==false||payload.scope!=='SUBMITTED_CONTRACTS_ONLY'||
    payload.tokenStandard!=='UNVERIFIED'||payload.evidence!=='CANDIDATE_RPC_READ_AT_BLOCK'||
    !Array.isArray(payload.entries)||payload.entries.length!==batch.length)return null;
  const expected=new Set(batch),seen=new Set<string>();let zero=0,unknown=0;
  const positiveEntries:PositiveEntry[]=[];
  for(const entry of payload.entries){
    const key=address(entry?.contractAddress);
    if(!key||!expected.has(key)||seen.has(key))return null;
    seen.add(key);
    if(entry.status==='ZERO'&&entry.rawAmount==='0')zero++;
    else if(entry.status==='UNKNOWN'&&entry.rawAmount===null)unknown++;
    else if(entry.status==='POSITIVE'&&isUint(entry.rawAmount)&&BigInt(entry.rawAmount)>0n&&BigInt(entry.rawAmount)<2n**256n&&
      Number.isSafeInteger(payload.block?.number)&&payload.block.number>=0&&
      (entry.formattedAmount===null||(typeof entry.formattedAmount==='string'&&/^\d{1,78}(\.\d{1,255})?$/.test(entry.formattedAmount)))){
      positiveEntries.push({contractAddress:key,rawAmount:entry.rawAmount,formattedAmount:entry.formattedAmount,blockNumber:payload.block.number});
    }else return null;
  }
  const positive=positiveEntries.length;
  if(payload.coverage?.requested!==batch.length||payload.coverage.positive!==positive||payload.coverage.zero!==zero||payload.coverage.unknown!==unknown||
    (payload.status==='SUCCESS'&&(unknown>0||payload.entries.some(e=>e.error!==null)))||
    ((zero+positive)>0&&(!Number.isSafeInteger(payload.block?.number)||payload.block.number<0||!/^0x[0-9a-f]{64}$/i.test(payload.block.hash))))return null;
  return {status:payload.status,positive,zero,unknown,positiveEntries,block:Number.isSafeInteger(payload.block?.number)?payload.block.number:null};
};
export async function runContractPreviewBatches(scope:BatchScope):Promise<PreviewProgress>{
  const contracts=parseAddresses(scope.contracts);const wallet=validatedWallet(scope.wallet);
  const fresh=(state:PreviewProgress['state'],reason:string|null=null):PreviewProgress=>({state,checked:0,positive:0,zero:0,unknown:0,unchecked:contracts.length,reason,positiveEntries:[],blocks:[]});
  const stale=()=>fresh('stale','ACCOUNT_CHANGED');
  const prior=scope.resume;
  // Explicit resumption of a locally retained, partial result only. No automatic
  // recovery loop for provider-wide failure, invalid scope, or rate limiting.
  if(prior&&(prior.state!=='stopped'||prior.reason!=='INCOMPLETE_RPC_BATCH'||prior.checked<=0||
    prior.checked%50!==0||prior.checked>=contracts.length||prior.unchecked!==contracts.length-prior.checked||
    prior.positive+prior.zero+prior.unknown!==prior.checked))return fresh('stopped','INVALID_PREVIEW_SCOPE');
  const progress:PreviewProgress=prior?{...prior,state:'running',reason:null}:fresh('running');
  if(!current(scope))return stale();
  if(!wallet||!validChain(scope.chainId)||!email(scope.scopeEmail))return fresh('stopped','INVALID_PREVIEW_SCOPE');
  for(let offset=progress.checked;offset<contracts.length;offset+=50){
    if(!current(scope))return stale();
    const batch=contracts.slice(offset,offset+50);
    try{
      const res=await scope.request('/api/assets/contract-preview',{
        credentials:'include',cache:'no-store',redirect:'error',signal:scope.signal,method:'POST',
        headers:{Accept:'application/json','Content-Type':'application/json','X-U7-Expected-Account':email(scope.scopeEmail)},
        body:JSON.stringify({walletId:wallet.walletId,chainId:scope.chainId,contracts:batch}),
      });
      if(!current(scope))return stale();
      if(!res.ok)return {...progress,state:'stopped',reason:res.status===429?'RATE_LIMITED':res.status===401||res.status===403?'AUTHORIZATION_REQUIRED':'PREVIEW_UNAVAILABLE'};
      const payload=await res.json();
      if(!current(scope))return stale();
      const result=batchResult(payload,batch,wallet,scope.chainId);
      if(!result)return {...progress,state:'stopped',reason:'INVALID_PREVIEW_RESPONSE'};
      progress.checked+=batch.length;progress.unchecked-=batch.length;progress.positive+=result.positive;progress.zero+=result.zero;progress.unknown+=result.unknown;
      progress.positiveEntries=[...progress.positiveEntries,...result.positiveEntries];
      if(result.block!==null)progress.blocks=[...progress.blocks,result.block];
      scope.onProgress?.({...progress});
      if(result.status!=='SUCCESS')return {...progress,state:'stopped',reason:result.status==='PARTIAL'&&result.block!==null&&result.positive+result.zero>0?'INCOMPLETE_RPC_BATCH':'RPC_SCAN_FAILED'};
    }catch{return current(scope)?{...progress,state:'stopped',reason:'PREVIEW_UNAVAILABLE'}:stale();}
  }
  return {...progress,state:'complete'};
}
