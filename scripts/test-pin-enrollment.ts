import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PinEnrollmentService, pinEnrollmentConfig, pinEnrollmentStatus, registeredPinWallet } from '../src/lib/pin-enrollment.js';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-pin-regression-'));
try {
  const config = { directory, encryptionKey: 'test-only-fixture-key-not-a-production-secret' };
  const a = '0x' + '1'.repeat(40);
  const b = '0x' + '2'.repeat(40);
  const owner = { userId: 'synthetic-owner', sessionId: 'synthetic-session', address: a };
  const other = { userId: 'synthetic-other', sessionId: 'other-session', address: b };
  const linked = { userId: owner.userId, assetSymbol: 'ETH', publicAddressEthereum: a, identityLocked: true, blockchainLinked: true, productionMode: 'live' };
  assert.equal(registeredPinWallet(owner.userId, [linked]), a);
  assert.equal(registeredPinWallet(other.userId, [linked]), null);
  assert.equal(registeredPinWallet(owner.userId, [{ ...linked, blockchainLinked: false }]), null);
  assert.equal(registeredPinWallet(owner.userId, [linked, linked]), null);
  assert.equal(pinEnrollmentConfig({ NODE_ENV: 'production', U7_PIN_STORE_DIR: directory, SOVEREIGN_ENCRYPTION_KEY: config.encryptionKey }), null);
  assert.equal(pinEnrollmentConfig({ SOVEREIGN_BIND_HOST: '127.0.0.1', SOVEREIGN_LEDGER_BACKEND: 'postgres', U7_PIN_STORE_DIR: directory, SOVEREIGN_ENCRYPTION_KEY: config.encryptionKey }), null);
  let now = 1_800_000_000_000, recovered = b, signedMessage = '';
  // Test-only verifier adapter; production injects ethers.verifyMessage.
  const service = new PinEnrollmentService((message) => { signedMessage = message; return recovered; }, () => now);
  const sig = '0x' + 'a'.repeat(130);
  const pin = '12345678';
  const challenge = service.challenge(config, owner);
  assert.throws(() => service.enroll(config, other, { challengeId: challenge.challengeId, signature: sig, pin }), /PIN_CHALLENGE_INVALID/);
  assert.throws(() => service.enroll(config, owner, { challengeId: challenge.challengeId, signature: sig, pin }), /PIN_SIGNATURE_INVALID/);
  assert.equal(signedMessage, challenge.message);
  assert.throws(() => service.enroll(config, owner, { challengeId: challenge.challengeId, signature: sig, pin }), /PIN_CHALLENGE_INVALID/);
  const stale = service.challenge(config, owner);
  now += 120_001;
  assert.throws(() => service.enroll(config, owner, { challengeId: stale.challengeId, signature: sig, pin }), /PIN_CHALLENGE_INVALID/);
  recovered = a;
  const next = service.challenge(config, owner);
  assert.throws(() => service.enroll(config, owner, { challengeId: next.challengeId, signature: sig, pin: '1234' }), /PIN_FORMAT_INVALID/);
  assert.deepEqual(service.enroll(config, owner, { challengeId: next.challengeId, signature: sig, pin }), { enrolled: true });
  assert.deepEqual(pinEnrollmentStatus(config, owner), { enrolled: true, walletChanged: false });
  assert.deepEqual(pinEnrollmentStatus(config, other), { enrolled: false, walletChanged: false });
  assert.deepEqual(pinEnrollmentStatus(config, { ...owner, address: b }), { enrolled: true, walletChanged: true });
  const file = path.join(directory, fs.readdirSync(directory)[0]);
  const bytes = fs.readFileSync(file, 'utf8');
  assert.ok(!bytes.includes(pin) && !bytes.includes(owner.userId));
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.throws(() => service.challenge(config, owner), /PIN_ALREADY_ENROLLED/);
  assert.throws(() => pinEnrollmentStatus({ ...config, encryptionKey: 'incorrect-key-does-not-replace-original' }, owner), /PIN_STORE_UNAVAILABLE/);
  assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  console.log('PASS: local PIN enrollment owner scope, single-use expiry, verifier rejection, durable encrypted readback and no replacement.');
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
