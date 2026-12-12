import { Router } from 'express';
import { globalProofEngine } from '../../audit/reserves';

export const auditRouter = Router();

// Reserve data is unavailable until verified production assets and ledger liabilities are configured.
auditRouter.get('/proof-of-reserves', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'RESERVE_DATA_UNVERIFIED',
    data: globalProofEngine.getProofOfReserves()
  });
});

auditRouter.post('/verify-account', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'RESERVE_PROOF_UNAVAILABLE',
    data: globalProofEngine.verifyAccountInProof('')
  });
});

// GET /api/v1/audit/compliance-logs
auditRouter.get('/compliance-logs', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'COMPLIANCE_EVIDENCE_UNAVAILABLE',
    data: []
  });
});
