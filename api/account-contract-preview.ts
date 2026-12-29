import { parseContractPreviewRequest, resolveContractPreviewTarget, previewAccountContracts } from '../src/lib/account-contract-preview.js';

type Dependencies = {
  readAccount: (userId: string) => { email?: unknown } | null;
  readWallets: (userId: string) => unknown;
  preview: typeof previewAccountContracts;
};
const normalizedEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';

/** Mounted behind the canonical session verifier and endpoint rate limiter. */
export function createContractPreviewHandler(deps: Dependencies) {
  const inFlight = new Set<string>();
  return async (req: any, res: any) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner) return res.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    if (req.user.mfa !== true) return res.status(403).json({ error: 'MFA_REQUIRED' });
    let admitted = false;
    try {
      const email = normalizedEmail(deps.readAccount(owner)?.email);
      if (!email) return res.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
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
      const current = resolveContractPreviewTarget(owner, request.walletId, deps.readWallets(owner));
      if (normalizedEmail(deps.readAccount(owner)?.email) !== email ||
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
