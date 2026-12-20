// Run with tsx scripts/monitor-consolidation.ts PRIVATE_DIR [--once] and EVM_RPC_URL_1.
// One worker per directory. intents.jsonl contains public expectations, never keys.
// This observer cannot approve, submit, retry or post entries to the ledger.
import { constants, closeSync, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { getAddress, Interface, isHexString, JsonRpcProvider, MaxUint256, ZeroAddress, type Provider } from 'ethers';
import { ETHEREUM_USDC, verifyNativeUsdcReceipt } from '../src/lib/native-usdc-receipt.js';

const token = new Interface([
  'function transfer(address,uint256)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
export type Intent = {
  chainId: 1; hash: string; from: string; to: string; asset: 'ETH' | 'USDC';
  amountRaw: string; nonce: number; startBlock: number;
};

function validIndex(value: number) { return Number.isSafeInteger(value) && value >= 0; }

export function parseIntent(input: Intent): Intent {
  if (Object.keys(input).sort().join() !== 'amountRaw,asset,chainId,from,hash,nonce,startBlock,to' ||
      input.chainId !== 1 || !isHexString(input.hash, 32) || !validIndex(input.nonce) ||
      !validIndex(input.startBlock) || !['ETH','USDC'].includes(input.asset) ||
      typeof input.amountRaw !== 'string' || !/^[1-9]\d{0,77}$/.test(input.amountRaw) ||
      BigInt(input.amountRaw) > MaxUint256) throw Error('INVALID_EXPECTATION');
  const from = getAddress(input.from), to = getAddress(input.to);
  if (from === to || [from,to].some(a => a === ZeroAddress || a === ETHEREUM_USDC)) throw Error('INVALID_PARTIES');
  return {...input, from, to, hash: input.hash.toLowerCase()};
}

// Locate the first historical block where the nonce was consumed. Pruned history,
// stale indexes and provider errors cannot establish cancellation or replacement.
async function findConsumption(p: Provider, i: Intent, tip: number) {
  let low = i.startBlock, high = tip;
  if (low > high) return null;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (await p.getTransactionCount(i.from, mid) > i.nonce) high = mid;
    else low = mid + 1;
  }
  const block = await p.getBlock(low, true);
  const match = block?.prefetchedTransactions.find(t => t.nonce === i.nonce && getAddress(t.from) === i.from);
  if (!match || match.chainId !== 1n || match.blockHash !== block?.hash ||
      !isHexString(match.hash, 32) || (await p.getBlock(low))?.hash !== block?.hash) return null;
  return match.hash.toLowerCase();
}

export async function inspect(p: Provider, input: Intent) {
  const i = parseIntent(input);
  if ((await p.getNetwork()).chainId !== 1n) throw Error('WRONG_CHAIN');
  const [tx, receipt, tip] = await Promise.all([
    p.getTransaction(i.hash), p.getTransactionReceipt(i.hash), p.getBlockNumber(),
  ]);
  const amount = BigInt(i.amountRaw);
  const usdc = i.asset === 'USDC';
  if (tx && (tx.hash.toLowerCase() !== i.hash || tx.chainId !== 1n ||
      getAddress(tx.from) !== i.from || tx.nonce !== i.nonce || !tx.to ||
      getAddress(tx.to) !== (usdc ? ETHEREUM_USDC : i.to) ||
      tx.value !== (usdc ? 0n : amount) ||
      tx.data !== (usdc ? token.encodeFunctionData('transfer', [i.to, amount]) : '0x'))) {
    return {state:'INTENT_MISMATCH'};
  }
  if (!receipt) {
    if (await p.getTransactionCount(i.from, tip) > i.nonce) {
      const replacement = await findConsumption(p, i, tip).catch(() => null);
      if (replacement === i.hash) return {state:'RECEIPT_UNAVAILABLE'};
      if (replacement) return {state:'REPLACEMENT_OBSERVED', replacementHash:replacement};
      return {state:'NONCE_CONSUMED_UNRESOLVED'};
    }
    if (tx?.blockHash) return {state:'RECEIPT_UNAVAILABLE'};
    return {state:tx ? 'PENDING_AT_PROVIDER' : 'UNKNOWN_OR_DROPPED'};
  }
  if (!tx || receipt.hash.toLowerCase() !== i.hash || !receipt.to ||
      getAddress(receipt.from) !== i.from || getAddress(receipt.to) !== getAddress(tx.to!) ||
      tx.blockHash !== receipt.blockHash || tx.blockNumber !== receipt.blockNumber ||
      !isHexString(receipt.blockHash, 32) || !validIndex(receipt.blockNumber) ||
      receipt.blockNumber > tip) return {state:'INCONSISTENT_RECEIPT'};
  const [block, finalized] = await Promise.all([
    p.getBlock(receipt.blockNumber), p.getBlock('finalized').catch(() => null),
  ]);
  if (block?.hash !== receipt.blockHash) return {state:'REORG_OR_INCONSISTENT'};
  const confirmations = tip - receipt.blockNumber + 1;
  const final = !!finalized && finalized.number >= receipt.blockNumber &&
    finalized.number <= tip && confirmations >= 2 && isHexString(finalized.hash, 32) &&
    (await p.getBlock(finalized.number))?.hash === finalized.hash;
  const facts = {
    blockNumber:receipt.blockNumber, blockHash:receipt.blockHash, confirmations,
    finalizedHeight:finalized?.number ?? null, receiptStatus:receipt.status,
    gasUsed:receipt.gasUsed.toString(), effectiveGasPriceWei:receipt.gasPrice.toString(),
    feeWei:(receipt.gasUsed * receipt.gasPrice + (receipt.blobGasUsed ?? 0n) * (receipt.blobGasPrice ?? 0n)).toString(),
  };
  if (receipt.status === 0) return {...facts, state:final ? 'FINALIZED_REVERT' : 'MINED_REVERT'};
  if (receipt.status !== 1) return {...facts, state:'UNKNOWN_STATUS'};
  let transferLogIndex: number | null = null;
  if (usdc) {
    const expected = token.encodeEventLog(token.getEvent('Transfer')!, [i.from, i.to, amount]);
    const logs = receipt.logs.filter(l => getAddress(l.address) === ETHEREUM_USDC &&
      l.topics[0] === expected.topics[0]);
    const log = logs[0];
    if (logs.length !== 1 || log.removed || log.transactionHash.toLowerCase() !== i.hash ||
        log.blockHash !== receipt.blockHash || log.data !== expected.data ||
        log.topics.join() !== expected.topics.join() || !validIndex(log.index)) {
      return {...facts, state:'UNVERIFIED_TRANSFER_EVENT'};
    }
    transferLogIndex = log.index;
    if (final) {
      const verified = await verifyNativeUsdcReceipt(p, i.hash, i.from, i.to, amount);
      if (verified.blockHash !== receipt.blockHash) return {state:'REORG_OR_INCONSISTENT'};
    }
  }
  return {...facts, transferLogIndex, state:final ? 'FINALIZED' : 'MINED_UNFINALIZED'};
}

function assertPrivate(stat: ReturnType<typeof lstatSync>, directory: boolean) {
  if (!stat || (directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) ||
      (Number(stat.mode) & 0o077) || stat.uid !== process.getuid?.()) throw Error('PRIVATE_PATH_REQUIRED');
}

export async function observeDirectory(p: Provider, dir: string) {
  assertPrivate(lstatSync(dir), true);
  const input = openSync(join(dir, 'intents.jsonl'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  let intents: Intent[];
  try {
    assertPrivate(fstatSync(input), false);
    const raw = readFileSync(input, 'utf8');
    if (!raw.trim() || !raw.endsWith('\n')) throw Error('INCOMPLETE_INPUT');
    intents = raw.trimEnd().split('\n').map(line => parseIntent(JSON.parse(line)));
    if (new Set(intents.map(i => i.hash)).size !== intents.length) throw Error('DUPLICATE_HASH');
  } finally { closeSync(input); }

  const fd = openSync(join(dir, 'observations.jsonl'), constants.O_APPEND | constants.O_CREAT |
    constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  try {
    assertPrivate(fstatSync(fd), false);
    const parent = openSync(dir, constants.O_RDONLY | constants.O_DIRECTORY);
    try { fsyncSync(parent); } finally { closeSync(parent); }
    let errors = 0;
    for (const intent of intents) {
      const result = await inspect(p, intent).catch(() => {
        errors++;
        return {state:'OBSERVATION_UNAVAILABLE'};
      });
      const record = {version:1, observedAt:new Date().toISOString(), intent,
        token:intent.asset === 'USDC' ? ETHEREUM_USDC : null, ...result};
      writeFileSync(fd, JSON.stringify(record) + '\n');
      fsyncSync(fd);
      console.log(intent.hash, result.state);
    }
    return errors;
  } finally { closeSync(fd); }
}

async function main() {
  const [, , dir, mode] = process.argv;
  const url = new URL(process.env.EVM_RPC_URL_1 || '');
  if (!dir || process.argv.length > 4 || (mode && mode !== '--once') ||
      url.protocol !== 'https:' || url.username || url.password) throw Error('CONFIGURATION_REQUIRED');
  const provider = new JsonRpcProvider(url.href, 1, {cacheTimeout:-1, batchMaxCount:1});
  try {
    do {
      const errors = await observeDirectory(provider, dir);
      if (mode === '--once') {
        if (errors) process.exitCode = 1;
        break;
      }
      await pause(60_000);
    } while (true);
  } finally { provider.destroy(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Monitor stopped. Check configuration, private directory and input format.'); process.exitCode = 1; });
}
