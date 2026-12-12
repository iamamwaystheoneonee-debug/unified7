import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import * as vaultStorage from '../src/lib/vault-storage';

assert.equal(typeof (vaultStorage as any).verifyWalletSignerForExecution, 'function',
  'execution must expose the existing cryptographic signer-to-authority verification');

const authoritySigner = ethers.Wallet.createRandom();
const valid = await (vaultStorage as any).verifyWalletSignerForExecution(authoritySigner, {
  expectedAuthority: authoritySigner.address,
  connectedWalletAddress: authoritySigner.address
});
assert.equal(valid.signerAddress, authoritySigner.address);
assert.equal(valid.expectedAddress, authoritySigner.address);
assert.equal(valid.isValid, true);

await assert.rejects(
  () => (vaultStorage as any).verifyWalletSignerForExecution(authoritySigner, {
    expectedAuthority: ethers.Wallet.createRandom().address,
    connectedWalletAddress: authoritySigner.address,
    operationContext: 'UNIFIED7_SEND:1:ETH:0x0000000000000000000000000000000000000001:0.1'
  }),
  /SIGNER_AUTHORITY_MISMATCH/
);

await assert.rejects(
  () => (vaultStorage as any).verifyWalletSignerForExecution(authoritySigner, {
    expectedAuthority: authoritySigner.address,
    connectedWalletAddress: ethers.Wallet.createRandom().address,
    operationContext: 'UNIFIED7_SEND:1:ETH:0x0000000000000000000000000000000000000001:0.1'
  }),
  /CONNECTED_WALLET_MISMATCH/
);

console.log('PASS: transaction signer must cryptographically match both configured authority and selected connected wallet.');
