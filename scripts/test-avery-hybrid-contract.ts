import assert from 'node:assert/strict';
import {
  HYBRID_RECONCILIATION_MATRIX,
  HYBRID_UNIFIED7_BACKEND_ORIGIN,
  NATIVE_DEV_ALLOWED_SCOPES,
  assertNativeDevScopesRestricted,
  evaluateTermuxBridgeCompatibility,
  verifyIndependentFinancialSigningBoundary,
} from '../src/lib/avery-hybrid-contract.js';

// 1. Native development scope restriction
const validScopes = assertNativeDevScopesRestricted([...NATIVE_DEV_ALLOWED_SCOPES]);
assert.equal(validScopes.ok, true);
assert.deepEqual(validScopes.allowed, ['termux:read', 'termux:write', 'termux:exec']);
assert.deepEqual(validScopes.rejected, []);

const escalatedScopes = assertNativeDevScopesRestricted([
  'termux:read',
  'wallet:sign',
  'ledger:write',
  'owner:admin',
  'vault:export',
  'secret:read',
  'trust:grant',
]);
assert.equal(escalatedScopes.ok, false);
assert.deepEqual(escalatedScopes.rejected, [
  'wallet:sign',
  'ledger:write',
  'owner:admin',
  'vault:export',
  'secret:read',
  'trust:grant',
]);

// 2. Independent financial signing authentication boundary
const baseValidSigning = {
  source: 'trust-mesh-signed-intent' as const,
  mfaVerified: true,
  ownerBindingMatched: true,
  signerMatchesAuthority: true,
  signerMatchesConnectedWallet: true,
  ed25519IntentVerified: true,
  grantActiveAndUnrevoked: true,
  providerLiveVerified: true,
};
assert.deepEqual(verifyIndependentFinancialSigningBoundary(baseValidSigning), {
  authorized: true,
  reasons: [],
});

for (const blockedSource of ['termux-agent', 'voice-transcript', 'memory-vault', 'gemini-tool'] as const) {
  const res = verifyIndependentFinancialSigningBoundary({ ...baseValidSigning, source: blockedSource });
  assert.equal(res.authorized, false);
  assert.ok(res.reasons.includes(`SOURCE_NOT_PERMITTED_FOR_SIGNING:${blockedSource}`));
}

const missingChecks = verifyIndependentFinancialSigningBoundary({
  ...baseValidSigning,
  mfaVerified: false,
  ownerBindingMatched: false,
  signerMatchesAuthority: false,
  signerMatchesConnectedWallet: false,
  ed25519IntentVerified: false,
  grantActiveAndUnrevoked: false,
  providerLiveVerified: false,
});
assert.equal(missingChecks.authorized, false);
assert.equal(missingChecks.reasons.length, 7);

// 3. Termux native bridge compatibility check (sovereigns.ca vs local dev host)
const compat = evaluateTermuxBridgeCompatibility(
  {
    ok: true,
    service: 'avery-termux-bridge',
    version: '2.0.0',
    protocol: 'termux-native-v2',
    authMode: 'bearer-device-token',
    cookieRequired: false,
    isPreviewCookieGated: true,
    agentScriptSha256: 'local-sha',
  },
  {
    ok: true,
    service: 'avery-termux-bridge',
    version: '2.0.0',
    protocol: 'termux-native-v2',
    authMode: 'bearer-device-token',
    cookieRequired: false,
    isPreviewCookieGated: false,
    agentScriptSha256: 'cloud-sha',
  },
  200,
);
assert.equal(compat.compatible, true);
assert.equal(compat.cloudOrigin, HYBRID_UNIFIED7_BACKEND_ORIGIN);
assert.equal(compat.scriptShaMatches, false);
assert.ok(compat.warnings.length === 2);

const incompat = evaluateTermuxBridgeCompatibility(
  { ok: true, service: 'avery-termux-bridge', version: '2.0.0', protocol: 'termux-native-v2', authMode: 'bearer-device-token', cookieRequired: false },
  { ok: true, service: 'avery-termux-bridge', version: '1.0.0', protocol: 'legacy', authMode: 'cookie', cookieRequired: true, isPreviewCookieGated: true },
  200,
);
assert.equal(incompat.compatible, false);
assert.ok(incompat.mismatches.length >= 4);

// 4. Reconciliation matrix covers all 5 required domains
const domains = HYBRID_RECONCILIATION_MATRIX.map((d) => d.domain);
assert.deepEqual(domains, [
  'persistent-memory',
  'voice-recognition',
  'trust-mesh',
  'authentication',
  'signer-interface',
]);

console.log('PASS: Avery hybrid local/cloud reconciliation contract verified (scopes, signing boundary, bridge compatibility, 5 domains).');
