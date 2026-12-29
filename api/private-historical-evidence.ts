import { contractPreviewSessionStatus } from './account-contract-preview.js';
import { parsePrivateHistoricalEvidenceConfig } from '../src/lib/private-historical-evidence.js';

type Dependencies={
  readAccount:(userId:string)=>{id?:unknown;email?:unknown;twoFactorEnabled?:unknown;mfaVersion?:unknown}|null;
  isRevoked:(sid:string)=>boolean;
  readRegister:()=>string|undefined;
};
const email=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';

/** Account-restricted display only. Configured evidence owner is not an execution/ownership grant. */
export function createPrivateHistoricalEvidenceHandler(deps:Dependencies) {
  return (req:any,res:any)=>{
    res.setHeader('Cache-Control','private, no-store');
    try {
      const owner=req.user?.id;
      const account=typeof owner==='string'&&owner?deps.readAccount(owner):null;
      const status=contractPreviewSessionStatus(req.user,account,deps.isRevoked);
      if(status!==200) return res.status(status).json({error:status===401?'AUTHENTICATION_REQUIRED':'MFA_REQUIRED'});
      if(account?.id!==owner) return res.status(401).json({error:'AUTHENTICATION_REQUIRED'});
      const scopeEmail=email(account.email);
      if(email(req.get('X-U7-Expected-Account'))!==scopeEmail) return res.status(409).json({error:'HISTORICAL_EVIDENCE_SCOPE_CHANGED'});
      const config=parsePrivateHistoricalEvidenceConfig(deps.readRegister());
      // No disclosure of configured principal, presence or contents to another account.
      if(!config || config.ownerUserId!==owner) return res.status(404).json({error:'HISTORICAL_EVIDENCE_UNAVAILABLE'});
      return res.json({source:'PRIVATE_HISTORICAL_VERIFICATION_REGISTER',scopeEmail,register:config.register,
        historicalOnly:true,spendability:'NOT_ASSERTED',authorizationChanged:false});
    }catch{return res.status(503).json({error:'HISTORICAL_EVIDENCE_UNAVAILABLE'});}
  };
}
