import assert from 'node:assert/strict';
import { AbiCoder, encodeBytes32String } from 'ethers';
import { decodeAaveTokenSymbol, parseAaveActionAmount, formatAaveAccountValue, waitForAaveFinality } from '../src/lib/aave-v3-account';

assert.equal(parseAaveActionAmount('1.250000', 6), 1_250_000n);
assert.equal(parseAaveActionAmount('0.00000001', 8), 1n);
assert.equal(formatAaveAccountValue('123456789'), '1.23456789');
assert.equal(decodeAaveTokenSymbol(AbiCoder.defaultAbiCoder().encode(['string'], ['USDC'])), 'USDC');
assert.equal(decodeAaveTokenSymbol(AbiCoder.defaultAbiCoder().encode(['bytes32'], [encodeBytes32String('MK...')])), 'MK...');
for (const value of ['', '0', '-1', '1e3', '1.0000001', '1.']) {
  assert.throws(() => parseAaveActionAmount(value, 6), /AAVE_AMOUNT_INVALID/);
}
assert.throws(() => parseAaveActionAmount('1', -1), /AAVE_DECIMALS_INVALID/);
const canonicalHash = `0x${'a'.repeat(64)}`;
let finalizedHeight = 12;
const provider = {
  getBlock: async (tag: string | number) => tag === 'finalized'
    ? { number: finalizedHeight, hash: `0x${'f'.repeat(64)}` }
    : { number: 10, hash: canonicalHash }
};
assert.equal(await waitForAaveFinality(provider as any, { blockNumber: 10, blockHash: canonicalHash }, { timeoutMs: 0 }), 'FINALIZED');
assert.equal(await waitForAaveFinality({ getBlock: async () => null } as any, { blockNumber: 10, blockHash: canonicalHash }, { timeoutMs: 0 }), 'PENDING_FINALITY');
assert.equal(await waitForAaveFinality({ getBlock: async (tag: string | number) => tag === 'finalized' ? { number: 10 } : { number: 10, hash: `0x${'b'.repeat(64)}` } } as any, { blockNumber: 10, blockHash: canonicalHash }, { timeoutMs: 0 }), 'REORGED');
finalizedHeight = 10;
console.log('PASS: Aave amounts are parsed exactly and account base values use 8 decimals.');
