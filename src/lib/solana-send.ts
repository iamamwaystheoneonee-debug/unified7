import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { parseUnits } from 'ethers';

import { SOLANA_GENESIS_HASHES } from './solana-wallet-scan.js';

export const SOLANA_MAINNET_GENESIS = SOLANA_GENESIS_HASHES['mainnet-beta'];
const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ASSOCIATED_TOKEN_PROGRAM = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');

type SolanaSendRpc = Pick<Connection, 'getLatestBlockhash' | 'getAccountInfo'> & {
  getGenesisHash(): Promise<string>;
  getFeeForMessage(message: ReturnType<Transaction['compileMessage']>, commitment: 'confirmed'): Promise<{ value: bigint | null }>;
  getBalance(address: PublicKey, commitment: 'confirmed'): Promise<bigint>;
  getMinimumBalanceForRentExemption(bytes: number, commitment: 'confirmed'): Promise<bigint>;
};

export function connectSolanaMainnet() {
  if (!process.env.SOLANA_RPC_URL) throw new Error('SOLANA_RPC_UNAVAILABLE');
  return new Connection(process.env.SOLANA_RPC_URL, 'confirmed');
}

export async function loadSolanaSigner() {
  const raw: unknown = JSON.parse(process.env.SOLANA_SIGNING_KEYPAIR_JSON || 'null');
  if (!Array.isArray(raw) || raw.length !== 64 ||
      !raw.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
    throw new Error('SOLANA_SIGNER_UNAVAILABLE');
  }
  const signer = await Keypair.fromSecretKey(Uint8Array.from(raw));
  if (signer.publicKey.toBase58() !== process.env.SOLANA_SOURCE_ADDRESS) {
    throw new Error('SOLANA_SIGNER_ADDRESS_MISMATCH');
  }
  return signer;
}

export async function prepareSolanaSend(
  rpc: SolanaSendRpc, from: PublicKey, recipient: string, asset: 'SOL' | 'USDC', amount: string
) {
  const to = new PublicKey(recipient);
  if (from.equals(to) || !PublicKey.isOnCurve(to.toBytes())) throw new Error('INVALID_RECIPIENT');
  const decimals = asset === 'SOL' ? 9 : 6;
  if (!new RegExp('^\\d+(\\.\\d{1,' + decimals + '})?$').test(amount)) throw new Error('INVALID_AMOUNT');
  const units = parseUnits(amount, decimals);
  if (units <= 0n || units > 0xffffffffffffffffn) throw new Error('INVALID_AMOUNT');
  if (await rpc.getGenesisHash() !== SOLANA_MAINNET_GENESIS) throw new Error('SEND_NETWORK_MISMATCH');

  let instruction: TransactionInstruction;
  let createRecipientAccount: TransactionInstruction | undefined;
  let rentLamports = 0n;
  if (asset === 'SOL') {
    instruction = SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: units });
  } else {
    const [source] = await PublicKey.findProgramAddress([from.toBytes(), TOKEN_PROGRAM.toBytes(), USDC_MINT.toBytes()], ASSOCIATED_TOKEN_PROGRAM);
    const [destination] = await PublicKey.findProgramAddress([to.toBytes(), TOKEN_PROGRAM.toBytes(), USDC_MINT.toBytes()], ASSOCIATED_TOKEN_PROGRAM);
    const [mint, sourceAccount, destinationAccount] = await Promise.all(
      [USDC_MINT, source, destination].map((address) => rpc.getAccountInfo(address, 'confirmed'))
    );
    if (!mint?.owner.equals(TOKEN_PROGRAM) || mint.data.length !== 82 || mint.data[44] !== decimals || mint.data[45] !== 1) {
      throw new Error('SPL_MINT_NOT_VERIFIED');
    }
    for (const [account, owner] of [[sourceAccount, from], [destinationAccount, to]] as const) {
      if (!account && owner.equals(to)) continue;
      if (!account?.owner.equals(TOKEN_PROGRAM) || account.data.length !== 165 || account.data[108] !== 1 ||
          !USDC_MINT.equals(new PublicKey(account.data.subarray(0, 32))) ||
          !owner.equals(new PublicKey(account.data.subarray(32, 64)))) {
        throw new Error('SPL_ASSOCIATED_ACCOUNT_UNAVAILABLE');
      }
    }
    if (!sourceAccount || Buffer.from(sourceAccount.data).readBigUInt64LE(64) < units) throw new Error('INSUFFICIENT_SPL_BALANCE');
    if (!destinationAccount) {
      rentLamports = await rpc.getMinimumBalanceForRentExemption(165, 'confirmed');
      createRecipientAccount = new TransactionInstruction({
        programId: ASSOCIATED_TOKEN_PROGRAM,
        data: Buffer.from([1]), // CreateIdempotent
        keys: [
          { pubkey: from, isSigner: true, isWritable: true },
          { pubkey: destination, isSigner: false, isWritable: true },
          { pubkey: to, isSigner: false, isWritable: false },
          { pubkey: USDC_MINT, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false }
        ]
      });
    }
    const data = Buffer.alloc(10);
    data[0] = 12; // SPL Token TransferChecked
    data.writeBigUInt64LE(units, 1);
    data[9] = decimals;
    instruction = new TransactionInstruction({
      programId: TOKEN_PROGRAM, data,
      keys: [
        { pubkey: source, isSigner: false, isWritable: true },
        { pubkey: USDC_MINT, isSigner: false, isWritable: false },
        { pubkey: destination, isSigner: false, isWritable: true },
        { pubkey: from, isSigner: true, isWritable: false }
      ]
    });
  }
  const latest = await rpc.getLatestBlockhash('confirmed');
  const transaction = new Transaction({ feePayer: from, ...latest });
  if (createRecipientAccount) transaction.add(createRecipientAccount);
  transaction.add(instruction);
  const [fee, balance] = await Promise.all([
    rpc.getFeeForMessage(transaction.compileMessage(), 'confirmed'),
    rpc.getBalance(from, 'confirmed')
  ]);
  if (fee.value === null) throw new Error('SOLANA_FEE_UNAVAILABLE');
  if (BigInt(balance) < BigInt(fee.value) + rentLamports + (asset === 'SOL' ? units : 0n)) throw new Error('INSUFFICIENT_SOL_BALANCE');
  return { transaction, feeLamports: fee.value, rentLamports };
}
