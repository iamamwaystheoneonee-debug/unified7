import { parseContractPreviewRequest, resolveContractPreviewTarget, previewAccountContracts } from '../src/lib/account-contract-preview.js';

type Dependencies = {
  readAccount: (userId: string) => { email?: unknown; twoFactorEnabled?: unknown; mfaVersion?: unknown } | null;
  isRevoked: (sid:string)=>boolean;
  now?: ()=>number;
  readWallets: (userId: string) => unknown;
  preview: typeof previewAccountContracts;
};
const normalizedEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';

// Session claims are set by the existing canonical requireAuth JWT verifier.
export function contractPreviewSessionStatus(user: any, account: ReturnType<Dependencies['readAccount']>,
  isRevoked: Dependencies['isRevoked'], now = Date.now): 200 | 401 | 403 {
  if (!user || typeof user.id !== 'string' || !user.id || typeof user.sid !== 'string' || !user.sid ||
      typeof user.exp !== 'number' || !Number.isFinite(user.exp) || user.exp * 1000 <= now() || isRevoked(user.sid) ||
      !normalizedEmail(account?.email)) return 401;
  const version = Number.isSafeInteger(Number(account?.mfaVersion)) ? Number(account?.mfaVersion) : 0;
  if (user.mfa !== true || !account?.twoFactorEnabled || user.mfaVersion !== version) return 403;
  return 200;
}
const sessionError = (res:any, status:401|403) => res.status(status).json({error:status===401?'AUTHENTICATION_REQUIRED':'MFA_REQUIRED'});

/** Separate metadata endpoint; the established registered-wallets response stays address-only. */
export function createContractPreviewTargetsHandler(deps: Dependencies) {
  return (req:any,res:any) => {
    res.setHeader('Cache-Control','private, no-store');
    try {
      const owner = req.user?.id;
      const account = typeof owner === 'string' && owner ? deps.readAccount(owner) : null;
      const status = contractPreviewSessionStatus(req.user,account,deps.isRevoked,deps.now);
      if(status!==200) return sessionError(res,status);
      const email = normalizedEmail(account?.email);
      if(normalizedEmail(req.get('X-U7-Expected-Account'))!==email) return res.status(409).json({error:'WALLET_PREVIEW_SCOPE_CHANGED'});
      const rows = deps.readWallets(owner);
      if(!Array.isArray(rows)) return res.status(503).json({error:'WALLET_REFERENCE_UNAVAILABLE'});
      const contractPreviewTargets = rows.flatMap(row=>{
        const selected = typeof row?.id==='string' && resolveContractPreviewTarget(owner,row.id,rows);
        return selected ? [{walletId:selected.addressId,address:selected.address,addressEvidence:selected.addressEvidence}] : [];
      });
      return res.json({success:true,source:'AUTHENTICATED_CONTRACT_PREVIEW_TARGETS',scopeEmail:email,contractPreviewTargets});
    } catch { return res.status(503).json({error:'CONTRACT_PREVIEW_UNAVAILABLE'}); }
  };
}

/** Mounted behind the canonical session verifier and endpoint rate limiter. */
export function createContractPreviewHandler(deps: Dependencies) {
  const inFlight = new Set<string>();
  return async (req: any, res: any) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner) return res.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    let admitted = false;
    try {
      const account = deps.readAccount(owner);
      const sessionStatus = contractPreviewSessionStatus(req.user,account,deps.isRevoked,deps.now);
      if(sessionStatus!==200) return sessionError(res,sessionStatus);
      const email = normalizedEmail(account?.email);
      if (normalizedEmail(req.get('X-U7-Expected-Account')) !== email) {
        return res.status(409).json({ error: 'WALLET_PREVIEW_SCOPE_CHANGED' });
      }
      let request;
      try { request = parseContractPreviewRequest(req.body); }
      catch { return res.status(400).json({ error: 'INVALID_CONTRACT_BATCH', message: 'Select one registered wallet, one supported chain, and 1–50 public contract addresses.' }); }
      const target = resolveContractPreviewTarget(owner, request.walletId, deps.readWallets(owner));
      if (!target) return res.status(404).json({ error: 'WALLET_REFERENCE_UNAVAILABLE' });
      if (inFlight.has(owner) || inFlight.size >= 4) return res.status(429).json({ error: 'CONTRACT_PREVIEW_BUSY' });
      inFlight.add(owner); admitted = true;
      const result = await deps.preview(request, target);
      const currentAccount = deps.readAccount(owner);
      const currentStatus = contractPreviewSessionStatus(req.user,currentAccount,deps.isRevoked,deps.now);
      if(currentStatus!==200) return sessionError(res,currentStatus);
      const current = resolveContractPreviewTarget(owner, request.walletId, deps.readWallets(owner));
      if (normalizedEmail(currentAccount?.email) !== email ||
          current?.address.toLowerCase() !== target.address.toLowerCase() ||
          current?.addressEvidence !== target.addressEvidence) {
        return res.status(409).json({ error: 'WALLET_PREVIEW_SCOPE_CHANGED' });
      }
      return res.status(200).json(result);
    } catch {
      return res.status(503).json({ error: 'CONTRACT_PREVIEW_UNAVAILABLE' });
    } finally { if (admitted) inFlight.delete(owner); }
  };
}
