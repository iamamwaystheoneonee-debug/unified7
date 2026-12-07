import assert from 'node:assert/strict';
import { Keypair, PublicKey, type BlockhashWithExpiryBlockHeight } from '@solana/web3.js';
import { prepareSolanaSend, SOLANA_MAINNET_GENESIS } from '../src/lib/solana-send';

async function main() {
  const from = (await Keypair.generate()).publicKey;
  const to = (await Keypair.generate()).publicKey;
  const rpc = {
    getGenesisHash: async () => SOLANA_MAINNET_GENESIS,
    getLatestBlockhash: async () => ({ blockhash: (await Keypair.generate()).publicKey.toBase58() as unknown as BlockhashWithExpiryBlockHeight['blockhash'], lastValidBlockHeight: 1n }),
    getFeeForMessage: async () => ({ context: { slot: 1 }, value: 5000n }),
    getBalance: async () => 2_000_000_000n,
    getMinimumBalanceForRentExemption: async () => 2_039_280n,
    getAccountInfo: async () => null
  };
  const native = await prepareSolanaSend(rpc, from, to.toBase58(), 'SOL', '0.000000001');
  assert.equal(Buffer.from(native.transaction.instructions[0].data).readBigUInt64LE(4), 1n);
  assert.equal(native.feeLamports, 5000n);
  await assert.rejects(() => prepareSolanaSend(rpc, from, to.toBase58(), 'SOL', '0.0000000001'), /INVALID_AMOUNT/);
  await assert.rejects(() => prepareSolanaSend({ ...rpc, getGenesisHash: async () => 'wrong' }, from, to.toBase58(), 'SOL', '1'), /NETWORK_MISMATCH/);
  await assert.rejects(() => prepareSolanaSend(rpc, from, to.toBase58(), 'USDC', '1'), /MINT/);
  const mint = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
  const program = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
  const associated = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
  const mintData = Buffer.alloc(82);
  mintData[44] = 6;
  mintData[45] = 1;
  const data = new Map([[mint.toBase58(), mintData]]);
  for (const owner of [from, to]) {
    const [ata] = await PublicKey.findProgramAddress([owner.toBytes(), program.toBytes(), mint.toBytes()], associated);
    const account = Buffer.alloc(165);
    account.set(mint.toBytes());
    account.set(owner.toBytes(), 32);
    account.writeBigUInt64LE(2_000_000n, 64);
    account[108] = 1;
    data.set(ata.toBase58(), account);
  }
  const tokenRpc = {
    ...rpc,
    getAccountInfo: async (address: PublicKey) => {
      const bytes = data.get(address.toBase58());
      return bytes ? { data: bytes, owner: program, executable: false, lamports: 0n, rentEpoch: 0n, space: BigInt(bytes.length) } : null;
    }
  };
  const token = await prepareSolanaSend(tokenRpc, from, to.toBase58(), 'USDC', '1.000001');
  const ix = token.transaction.instructions[0];
  assert.ok(ix.programId.equals(program));
  assert.ok(ix.keys[1].pubkey.equals(mint));
  assert.equal(ix.data[0], 12);
  assert.equal(Buffer.from(ix.data).readBigUInt64LE(1), 1_000_001n);
  assert.equal(ix.data[9], 6);
  await assert.rejects(() => prepareSolanaSend(tokenRpc, from, to.toBase58(), 'USDC', '3'), /INSUFFICIENT_SPL_BALANCE/);
  const [destination] = await PublicKey.findProgramAddress([to.toBytes(), program.toBytes(), mint.toBytes()], associated);
  data.delete(destination.toBase58());
  const withRent = await prepareSolanaSend(tokenRpc, from, to.toBase58(), 'USDC', '1');
  assert.equal(withRent.rentLamports, 2_039_280n);
  assert.equal(withRent.transaction.instructions.length, 2);
  assert.ok(withRent.transaction.instructions[0].programId.equals(associated));
  assert.equal(withRent.transaction.instructions[0].data[0], 1);
  mintData[44] = 9;
  await assert.rejects(() => prepareSolanaSend(tokenRpc, from, to.toBase58(), 'USDC', '1'), /MINT/);
  console.log('Solana send preflight passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
