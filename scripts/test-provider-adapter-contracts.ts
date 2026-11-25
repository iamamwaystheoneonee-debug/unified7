import assert from 'node:assert/strict';
import {
  assertVerifiedAcknowledgement,
  classifyHttpTransport,
  providerEventIdempotencyKey
} from '../src/lib/provider-adapter-contracts.js';

const valid = {
  rail: 'lynx' as const,
  operation: 'SUBMIT_PAYMENT' as const,
  kind: 'APPLICATION' as const,
  accepted: true,
  final: false,
  cryptographicallyVerified: true as const,
  providerStatusCode: 'ACCEPTED',
  providerEventId: 'evt-2026-0001',
  clientReference: 'UN7-TEST-001',
  observedAt: '2026-11-25T00:00:00.000Z',
  payloadSha256: 'a'.repeat(64)
};

assert.doesNotThrow(() => assertVerifiedAcknowledgement(valid, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}));
assert.throws(() => assertVerifiedAcknowledgement(valid, {
  rail: 'fednow', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /CONTEXT_MISMATCH/);
assert.throws(() => assertVerifiedAcknowledgement({...valid, clientReference: 'OTHER'}, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /REFERENCE_MISMATCH/);
assert.throws(() => assertVerifiedAcknowledgement({...valid, cryptographicallyVerified: false} as any, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /SIGNATURE_NOT_VERIFIED/);
assert.throws(() => assertVerifiedAcknowledgement({...valid, payloadSha256: 'not-a-digest'}, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /INVALID_PAYLOAD_DIGEST/);
assert.equal(providerEventIdempotencyKey('interac', 'evt-1'), 'provider-event:interac:evt-1');
assert.throws(() => providerEventIdempotencyKey('interac', ''), /INVALID_PROVIDER_EVENT_ID/);
assert.equal(classifyHttpTransport(202), 'TRANSPORT_ACCEPTED');
assert.equal(classifyHttpTransport(503), 'TRANSPORT_REJECTED');

console.log('Provider adapter contract tests passed (9 assertions).');
