import assert from 'node:assert/strict';
import { ProofOfReservesEngine } from '../audit/reserves';

const engine = new ProofOfReservesEngine();
const reserveReport = engine.getProofOfReserves();
assert.equal(reserveReport.verifiedStatus, 'UNVERIFIED');
assert.equal(reserveReport.totalVaultReservesUSD, undefined);
assert.equal(reserveReport.totalCustomerLiabilitiesUSD, undefined);
assert.equal(reserveReport.reserveRatioPercent, undefined);
assert.equal(reserveReport.merkleRoot, undefined);
assert.deepEqual(reserveReport.assetBreakdown, []);

const accountProof = engine.verifyAccountInProof('unknown-account');
assert.equal(accountProof.found, false);
assert.equal(accountProof.isVerified, false);
assert.equal(accountProof.accountHash, undefined);
assert.deepEqual(accountProof.proofPath, []);

console.log('PASS: U7D reserve reporting never presents unverified balances or account proofs as verified.');

import { auditRouter } from '../api/routes/auditRoutes';

function invokeAuditRoute(path: string, method: string) {
  const routeLayer = (auditRouter as any).stack.find((layer: any) => layer.route?.path === path && layer.route?.methods?.[method]);
  assert.ok(routeLayer, `expected ${method.toUpperCase()} ${path} route`);
  const handler = routeLayer.route.stack[0].handle;
  const result: { status?: number; body?: any } = {};
  handler({}, {
    status(code: number) { result.status = code; return this; },
    json(body: any) { result.body = body; return this; }
  }, () => assert.fail('audit route unexpectedly called next'));
  return result;
}

for (const [path, method, error] of [
  ['/proof-of-reserves', 'get', 'RESERVE_DATA_UNVERIFIED'],
  ['/verify-account', 'post', 'RESERVE_PROOF_UNAVAILABLE'],
  ['/compliance-logs', 'get', 'COMPLIANCE_EVIDENCE_UNAVAILABLE']
] as const) {
  const response = invokeAuditRoute(path, method);
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error, error);
}
