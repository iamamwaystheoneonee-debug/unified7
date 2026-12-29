import React, {useEffect, useRef, useState} from 'react';
import {MAX_PREVIEW_FILE_BYTES, PREVIEW_CHAINS, parseLocalContractCandidates, readPreviewWallets, runContractPreviewBatches,
  type PreviewChain, type PreviewWallet, type PreviewProgress} from '../lib/contract-preview-client';

type Props={scopeEmail:string;sessionCurrent:()=>boolean;connectedWalletAddress?:string|null};
const reasonText:Record<string,string>={
  RATE_LIMITED:'Rate limit reached. Unchecked contracts remain unverified.',
  AUTHORIZATION_REQUIRED:'The existing authenticated session is required. Unchecked contracts remain unverified.',
  INCOMPLETE_RPC_BATCH:'Some candidate responses were unavailable. You may deliberately continue with the unchecked contracts.',
  RPC_SCAN_FAILED:'The network or block check did not produce confirmed observations. Remaining contracts were not checked.',
  PREVIEW_UNAVAILABLE:'Preview unavailable. Remaining contracts were not checked.',
  INVALID_PREVIEW_RESPONSE:'The response could not be matched to this preview. Remaining contracts were not checked.',
};
/** Private ephemeral addition to the existing wallet inventory, not a send/import action. */
export default function ContractDiscoveryPreview({scopeEmail,sessionCurrent,connectedWalletAddress}:Props) {
  const [targets,setTargets]=useState<PreviewWallet[]|null>(null);
  const [opened,setOpened]=useState(false);
  const [walletId,setWalletId]=useState('');
  const [chainId,setChainId]=useState<PreviewChain>(1);
  const [file,setFile]=useState<ReturnType<typeof parseLocalContractCandidates>|null>(null);
  const [error,setError]=useState('');
  const [progress,setProgress]=useState<PreviewProgress|null>(null);
  const [busy,setBusy]=useState(false);
  const request=useRef<AbortController|null>(null);
  const generation=useRef(0);
  useEffect(()=>{
    const reset=()=>{generation.current++; request.current?.abort();request.current=null;
      setOpened(false);setTargets(null);setWalletId('');setFile(null);setProgress(null);setBusy(false);setError('');};
    reset();
    const invalidate=(event:StorageEvent)=>{if(event.key===null||['cb_auth_jwt_token','cb_auth_authenticated','cb_auth_email'].includes(event.key))reset();};
    window.addEventListener('storage',invalidate);
    return ()=>{generation.current++;request.current?.abort();window.removeEventListener('storage',invalidate);};
  },[scopeEmail,sessionCurrent]);
  const current=(controller:AbortController,epoch:number)=>!controller.signal.aborted&&generation.current===epoch&&sessionCurrent();
  async function loadTargets(){
    if(opened||!sessionCurrent())return;
    setOpened(true);setError('');setTargets(null);
    request.current?.abort();const controller=new AbortController();request.current=controller;const epoch=generation.current;
    const rows=await readPreviewWallets({scopeEmail,isCurrent:()=>current(controller,epoch),request:fetch,signal:controller.signal});
    if(!current(controller,epoch))return;
    request.current=null;
    if(!rows){setError('Existing account wallet references could not be loaded. Close and reopen this panel to retry.');return;}
    setTargets(rows);
    const connected=rows.filter(row=>row.address===connectedWalletAddress?.toLowerCase()&&row.addressEvidence==='AUTHENTICATED_USER_WALLET_RECORD');
    setWalletId(connected.length===1?connected[0].walletId:rows.length===1?rows[0].walletId:'');
  }
  function close(){
    generation.current++;request.current?.abort();request.current=null;
    setOpened(false);setTargets(null);setWalletId('');setFile(null);setProgress(null);setError('');setBusy(false);
  }
  async function readFile(selected:File|undefined){
    const epoch=++generation.current;
    setFile(null);setProgress(null);setError('');
    if(!selected||busy||!sessionCurrent())return;
    if(selected.size>MAX_PREVIEW_FILE_BYTES){setError('Choose a contract-address-only JSON file under 256 KiB.');return;}
    try{
      const parsed=parseLocalContractCandidates(await selected.text());
      if(epoch!==generation.current||!sessionCurrent())return;
      setFile(parsed);if(parsed.chainId!==null)setChainId(parsed.chainId);
    }catch{if(epoch===generation.current&&sessionCurrent())setError('Invalid file. Use an address-only JSON array or UNIFIED7 contract-candidate manifest; no ledger, secrets or balance records.');}
  }
  async function start(continueRemaining=false){
    if(busy||request.current||!file||!targets||!sessionCurrent())return;
    const wallet=targets.find(row=>row.walletId===walletId);if(!wallet)return;
    const chosen=file;const resume=continueRemaining?progress??undefined:undefined;
    if(continueRemaining&&(!resume||resume.state!=='stopped'||resume.reason!=='INCOMPLETE_RPC_BATCH'))return;
    const epoch=++generation.current;
    const controller=new AbortController();request.current=controller;
    const active=()=>current(controller,epoch);
    setBusy(true);if(!resume)setProgress(null);setError('');
    try{
      // Fresh canonical target check before any candidate contract payload is sent.
      const fresh=await readPreviewWallets({scopeEmail,isCurrent:active,request:fetch,signal:controller.signal});
      if(!active())return;
      if(!fresh?.some(row=>row.walletId===wallet.walletId&&row.address===wallet.address&&row.addressEvidence===wallet.addressEvidence)){
        setError('The selected wallet reference changed. Close and reopen the panel.');return;
      }
      const result=await runContractPreviewBatches({scopeEmail,wallet,chainId:chosen.chainId??chainId,contracts:chosen.contracts,resume,
        isCurrent:active,request:fetch,signal:controller.signal,onProgress:p=>{if(active())setProgress(p);}});
      if(active()&&result.state!=='stale')setProgress(result);
    }finally{if(active()){setBusy(false);request.current=null;}}
  }
  if(!sessionCurrent())return null;
  return <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-700 space-y-2" aria-label="Find token contracts">
    {!opened?<button type="button" className="font-semibold underline" onClick={()=>void loadTargets()}>Find token contracts</button>:<>
      <div className="flex items-center justify-between"><strong>Find token contracts</strong><button type="button" onClick={close} className="underline">{busy?'Stop and close':'Close'}</button></div>
      <p>Check a private contract-address list against an existing wallet using live blockchain reads. The selected public wallet and contract queries are sent to the configured blockchain RPC provider. No file or results are saved locally, no balance is imported and no transaction is authorized.</p>
      {!targets&&!error&&<p role="status">Loading existing wallet references…</p>}
      {targets?.length===0&&<p>No existing EVM wallet references are available in this account.</p>}
      {targets&&targets.length>0&&<>
        <label className="block">Existing wallet <select className="block w-full rounded border p-1" value={walletId} disabled={busy}
          onChange={e=>{setWalletId(e.target.value);setProgress(null);}}><option value="">Select wallet</option>
          {targets.map(row=><option key={row.walletId} value={row.walletId}>{row.addressEvidence==='USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'?'Watch-only':'Registered wallet'} · {row.address}</option>)}</select></label>
        <label className="block">Contract network <select className="block w-full rounded border p-1" value={chainId} disabled={busy||file?.chainId!=null}
          onChange={e=>{setChainId(Number(e.target.value) as PreviewChain);setProgress(null);}}>
          {Object.entries(PREVIEW_CHAINS).map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>
        <label className="block">Choose contract-address JSON <input className="block max-w-full" type="file" accept=".json,application/json" disabled={busy}
          onChange={e=>{const selected=e.target.files?.[0];e.target.value='';void readFile(selected);}}/></label>
        {file&&<p>{file.contracts.length} unique contract candidates{file.chainId!=null?' · fixed to '+PREVIEW_CHAINS[file.chainId]+' by the file (individual chain membership not verified)':''}.</p>}
        <button type="button" disabled={!file||!walletId||busy} onClick={()=>void start()} className="rounded bg-slate-800 px-3 py-2 text-white disabled:opacity-50">{busy?'Checking candidates…':'Preview live balances'}</button>
      </>}
      {error&&<p role="alert" className="text-amber-800">{error}</p>}
      {progress&&<div role="status" className="space-y-1">
        <p>{progress.checked} checked · {progress.positive} positive · {progress.zero} zero · {progress.unknown} unavailable · {progress.unchecked} unchecked</p>
        {progress.state==='complete'&&<p>Candidate list checked. Each batch has its own block; token identity, value and spendability are not verified.</p>}
        {progress.reason&&<p className="text-amber-800">{reasonText[progress.reason]??'Preview stopped.'}</p>}
        {progress.state==='stopped'&&progress.reason==='INCOMPLETE_RPC_BATCH'&&progress.unchecked>0&&<button type="button" className="rounded border px-2 py-1" disabled={busy} onClick={()=>void start(true)}>Continue unchecked contracts</button>}
        {progress.positiveEntries.length>0&&<details><summary>Positive contract responses ({progress.positiveEntries.length})</summary><ul className="max-h-48 overflow-auto">
          {progress.positiveEntries.map(row=><li key={row.contractAddress} className="break-all border-t py-1">{row.contractAddress} · {row.formattedAmount===null?'Raw amount '+row.rawAmount:row.formattedAmount} · block {row.blockNumber}</li>)}
        </ul><p>Contract standard and spendability are unverified; raw responses are not credited assets.</p></details>}
      </div>}
    </>}
  </div>;
}
