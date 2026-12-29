/** Display-only historical evidence. No registration, balance, signer or execution state. */
const classifications = ['RECORDED_STATUS', 'HISTORICAL_PROOF_REVALIDATED', 'REPORTED_TEST', 'REPORTED_UNCORROBORATED', 'HISTORICAL_OBSERVATION', 'LIMITATION'] as const;
export type EvidenceClassification = typeof classifications[number];
export type HistoricalEvidenceRegister = {
  schema: 'UNIFIED7_HISTORICAL_VERIFICATION_V1';
  asOf: string;
  sections: Array<{title:string;entries:Array<{date:string;classification:EvidenceClassification;record:string;source:string}>}>;
};
const exactKeys = (value:unknown, keys:string[]):value is Record<string,unknown> =>
  !!value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const text = (value:unknown, max:number):value is string =>
  typeof value==='string' && value.trim().length>0 && value.length<=max;
const date = (value:unknown):value is string => text(value,80);
export function parseHistoricalEvidenceRegister(value:unknown):HistoricalEvidenceRegister|null {
  if(!exactKeys(value,['schema','asOf','sections']) || value.schema!=='UNIFIED7_HISTORICAL_VERIFICATION_V1' ||
    !date(value.asOf) || !Array.isArray(value.sections) || value.sections.length<1 || value.sections.length>12) return null;
  const sections:HistoricalEvidenceRegister['sections']=[];
  for(const section of value.sections) {
    if(!exactKeys(section,['title','entries']) || !text(section.title,120) || !Array.isArray(section.entries) ||
      section.entries.length<1 || section.entries.length>30) return null;
    const entries:HistoricalEvidenceRegister['sections'][number]['entries']=[];
    for(const row of section.entries) {
      if(!exactKeys(row,['date','classification','record','source']) || !date(row.date) ||
        !classifications.includes(row.classification as EvidenceClassification) || !text(row.record,1400) || !text(row.source,350)) return null;
      entries.push({date:row.date,classification:row.classification as EvidenceClassification,record:row.record,source:row.source});
    }
    sections.push({title:section.title,entries});
  }
  return {schema:'UNIFIED7_HISTORICAL_VERIFICATION_V1',asOf:value.asOf,sections};
}
export function parsePrivateHistoricalEvidenceConfig(raw:string|undefined):{ownerUserId:string;register:HistoricalEvidenceRegister}|null {
  if(typeof raw!=='string' || raw.length>64*1024) return null;
  try {
    const data:unknown=JSON.parse(raw);
    if(!exactKeys(data,['ownerUserId','register']) || !text(data.ownerUserId,160) || data.ownerUserId.trim()!==data.ownerUserId) return null;
    const register=parseHistoricalEvidenceRegister(data.register);
    return register ? {ownerUserId:data.ownerUserId,register} : null;
  }catch{return null;}
}
type Scope={scopeEmail:string;isCurrent:()=>boolean;request:typeof fetch;signal?:AbortSignal};
const email=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';
export async function readHistoricalEvidence(scope:Scope):Promise<HistoricalEvidenceRegister|null> {
  const current=()=>!scope.signal?.aborted && scope.isCurrent();
  if(!current() || !email(scope.scopeEmail))return null;
  try {
    const response=await scope.request('/api/assets/historical-verification',{credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:scope.signal,headers:{Accept:'application/json','X-U7-Expected-Account':email(scope.scopeEmail)}});
    if(!response.ok || !current())return null;
    const data=await response.json();
    if(!current() || data?.source!=='PRIVATE_HISTORICAL_VERIFICATION_REGISTER' || data.historicalOnly!==true ||
      data.spendability!=='NOT_ASSERTED' || data.authorizationChanged!==false || email(data.scopeEmail)!==email(scope.scopeEmail))return null;
    return parseHistoricalEvidenceRegister(data.register);
  }catch{return null;}
}
