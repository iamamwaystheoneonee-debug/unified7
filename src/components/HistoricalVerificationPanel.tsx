import React, { useEffect, useRef, useState } from 'react';
import { parseHistoricalEvidenceRegister, readHistoricalEvidence, type HistoricalEvidenceRegister, type EvidenceClassification } from '../lib/private-historical-evidence';

const labels:Record<EvidenceClassification,string>={
  RECORDED_STATUS:'Recorded historical status',
  HISTORICAL_PROOF_REVALIDATED:'Historical proof revalidated',
  REPORTED_TEST:'Historical test result',
  REPORTED_UNCORROBORATED:'Reported, original evidence not independently verified',
  HISTORICAL_OBSERVATION:'Historical observation',
  LIMITATION:'Evidence limitation'
};

export function HistoricalVerificationView({register,origin}:{register:HistoricalEvidenceRegister;origin:'server'|'local'}) {
  return <div className="space-y-3 text-xs text-slate-700">
    <p className="font-semibold text-amber-800">Historical record only · {origin==='server'?'Account-scoped register':'Locally selected evidence register'} · as of {register.asOf}</p>
    {origin==='local'&&<p className="text-slate-600">Classifications and source claims come from the selected file; this app has not independently verified them.</p>}
    <p>Current spendability is not asserted. Historical registration, signatures, balances and test results are not present signer access, current balance ownership, permission to spend or settlement receipts. This view cannot change any wallet or transaction state.</p>
    {register.sections.map((section,index)=><details key={index} className="rounded-lg border border-slate-200 p-2">
      <summary className="font-semibold">{section.title} ({section.entries.length})</summary>
      <ul className="divide-y divide-slate-200">
        {section.entries.map((entry,i)=><li className="space-y-1 py-2 break-words" key={i}>
          <p className="font-medium">{entry.date} · {labels[entry.classification]}</p>
          <p className="break-words whitespace-pre-wrap">{entry.record}</p>
          <p className="text-slate-500 break-words">Source: {entry.source}</p>
        </li>)}
      </ul>
    </details>)}
  </div>;
}

/** An explicitly opened, session-scoped in-memory record; no browser cache or wallet mutations. */
export default function HistoricalVerificationPanel({scopeEmail,sessionCurrent}:{scopeEmail:string;sessionCurrent:()=>boolean}){
  const [opened,setOpened]=useState(false);
  const [loading,setLoading]=useState(false);
  const [evidence,setEvidence]=useState<{register:HistoricalEvidenceRegister;origin:'server'|'local'}|null>(null);
  const [status,setStatus]=useState('');
  const generation=useRef(0);
  const request=useRef<AbortController|null>(null);
  const invalidate=()=>{generation.current++;request.current?.abort();request.current=null;setEvidence(null);setLoading(false);setStatus('');setOpened(false);};
  useEffect(()=>{
    invalidate();
    const changed=(event:StorageEvent)=>{
      if(event.key===null||['cb_auth_jwt_token','cb_auth_authenticated','cb_auth_email'].includes(event.key))invalidate();
    };
    window.addEventListener('storage',changed);
    return()=>{generation.current++;request.current?.abort();window.removeEventListener('storage',changed);};
  },[scopeEmail,sessionCurrent]);
  const current=(epoch:number)=>generation.current===epoch&&sessionCurrent();
  async function open(){
    if(!sessionCurrent())return;
    const epoch=++generation.current;
    request.current?.abort();
    const controller=new AbortController();request.current=controller;
    setOpened(true);setEvidence(null);setStatus('');setLoading(true);
    const register=await readHistoricalEvidence({scopeEmail,isCurrent:()=>current(epoch),request:fetch,signal:controller.signal});
    if(!current(epoch)||controller.signal.aborted)return;
    request.current=null;setLoading(false);
    if(register)setEvidence({register,origin:'server'});
    else setStatus('No account-scoped register is currently available. You can open your private saved register locally below.');
  }
  async function readLocal(file:File|undefined){
    const epoch=++generation.current;
    request.current?.abort();request.current=null;
    setEvidence(null);setLoading(false);setStatus('');
    if(!file||!sessionCurrent())return;
    if(file.size>64*1024){setStatus('Choose a historical register JSON file smaller than 64 KiB.');return;}
    try{
      const register=parseHistoricalEvidenceRegister(JSON.parse(await file.text()));
      if(!current(epoch))return;
      if(!register){setStatus('This file is not a valid historical verification register.');return;}
      setEvidence({register,origin:'local'});
    }catch{if(current(epoch))setStatus('The historical verification register could not be read.');}
  }
  if(!sessionCurrent())return null;
  return <section className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 space-y-3" aria-label="Historical verification register">
    {!opened?<button className="font-semibold underline" type="button" onClick={()=>void open()}>Historical verification &amp; audit evidence</button>:<>
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Historical verification &amp; audit evidence</h3><button type="button" onClick={invalidate} className="underline">Close and clear</button></div>
      {loading&&<p role="status">Checking the current authenticated account for saved historical evidence…</p>}
      {status&&<p role="status" className="text-amber-800">{status}</p>}
      <label className="block">Open a private saved register (JSON)
        <input className="block max-w-full" type="file" accept=".json,application/json" onChange={e=>{const file=e.target.files?.[0];e.target.value='';void readLocal(file);}}/>
      </label>
      <p className="text-slate-500">File contents stay within this view, are never uploaded or stored, and clear on close or account change. Use the historical register only, never a keystore, PIN or recovery phrase.</p>
      {evidence&&<HistoricalVerificationView {...evidence}/>}
    </>}
  </section>;
}
