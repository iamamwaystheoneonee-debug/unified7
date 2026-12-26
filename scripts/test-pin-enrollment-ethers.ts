import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Wallet, verifyMessage } from 'ethers';
import { PinEnrollmentService, pinEnrollmentStatus } from '../src/lib/pin-enrollment.js';

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-ethers-pin-fixture-'));
  try {
    const config = { directory, encryptionKey: 'fixture-only-separate-from-production-key-material' };
    // In-memory synthetic test signers only. No account access, RPC or transaction.
    const signer = Wallet.createRandom(), other = Wallet.createRandom();
    const owner = { userId: 'fixture-owner', sessionId: 'fixture-session', address: signer.address.toLowerCase() };
    const service = new PinEnrollmentService(verifyMessage);
    const first = service.challenge(config, owner);
    const unrelatedSignature = await other.signMessage(first.message);
    assert.throws(() => service.enroll(config, owner, { challengeId: first.challengeId, signature: unrelatedSignature, pin: '12345678' }), /PIN_SIGNATURE_INVALID/);
    const second = service.challenge(config, owner);
    const signature = await signer.signMessage(second.message);
    assert.deepEqual(service.enroll(config, owner, { challengeId: second.challengeId, signature, pin: '12345678' }), { enrolled: true });
    assert.equal(pinEnrollmentStatus(config, owner).enrolled, true);
    console.log('PASS: real EIP-191 fixture signature accepted; unrelated signature rejected.');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
void main().catch(error => { console.error('PIN signature regression failed:', error instanceof Error ? error.message : 'unknown'); process.exitCode = 1; });
