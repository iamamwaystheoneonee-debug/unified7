import { Interface, isAddress, JsonRpcProvider, type JsonRpcProvider as JsonRpcProviderType } from 'ethers';

const TRANSFER_INTERFACE = new Interface([
  'function transfer(address to,uint256 value) returns (bool)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);

export type EvmReceiptExpectation = {
  chainId: number;
  transactionHash: string;
  from: string;
  to: string;
  amountRaw: string;
  tokenAddress?: string;
};

export type EvmReceiptVerification =
  | { status: 'NOT_FOUND' }
  | { status: 'FAILED'; transactionHash: string; blockNumber: number }
  | { status: 'PENDING_FINALITY'; transactionHash: string; blockNumber: number; finalizedBlockNumber: number }
  | {
      status: 'SETTLED'; transactionHash: string; chainId: number; blockNumber: number;
      blockHash: string; from: string; to: string; amountRaw: string; tokenAddress: string | null;
      gasUsed: string; effectiveGasPrice: string | null; evidence: 'EVM_RECEIPT_AND_FINALIZED_BLOCK'; verifiedAt: string;
    };

type ReadProvider = Pick<JsonRpcProviderType, 'getNetwork' | 'getTransaction' | 'getTransactionReceipt' | 'getBlock' | 'destroy'>;

/** Verify an Avalanche C-Chain transfer against its transaction, receipt, and settled block. */
export async function verifyAvalancheReceipt(
  expected: EvmReceiptExpectation,
  providerFactory: (rpcUrl: string) => ReadProvider = (url) => new JsonRpcProvider(url, 43114)
): Promise<EvmReceiptVerification> {
  if (expected.chainId !== 43114) throw new Error('AVALANCHE_CHAIN_ID_REQUIRED');
  if (!/^0x[0-9a-f]{64}$/i.test(expected.transactionHash) || !isAddress(expected.from) || !isAddress(expected.to) ||
      !/^(0|[1-9]\d*)$/.test(expected.amountRaw) ||
      (expected.tokenAddress !== undefined && !isAddress(expected.tokenAddress))) {
    throw new Error('INVALID_AVALANCHE_RECEIPT_EXPECTATION');
  }

  const rpcUrl = process.env.EVM_RPC_URL_43114 || 'https://api.avax.network/ext/bc/C/rpc';
  const provider = providerFactory(rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (Number(network.chainId) !== 43114) throw new Error('AVALANCHE_RPC_CHAIN_ID_MISMATCH');
    const [transaction, receipt] = await Promise.all([
      provider.getTransaction(expected.transactionHash),
      provider.getTransactionReceipt(expected.transactionHash),
    ]);
    if (!transaction || !receipt) return { status: 'NOT_FOUND' };
    if (String(transaction.hash).toLowerCase() !== expected.transactionHash.toLowerCase() ||
        String(receipt.hash).toLowerCase() !== expected.transactionHash.toLowerCase()) {
      throw new Error('AVALANCHE_TRANSACTION_HASH_MISMATCH');
    }
    if (Number((transaction as any).chainId) !== 43114) throw new Error('AVALANCHE_TRANSACTION_CHAIN_MISMATCH');
    const blockNumber = Number(receipt.blockNumber);
    if (!Number.isSafeInteger(blockNumber) || blockNumber < 0) throw new Error('INVALID_AVALANCHE_RECEIPT_BLOCK');
    if (Number(receipt.status) !== 1) return { status: 'FAILED', transactionHash: expected.transactionHash, blockNumber };

    const [finalized, includedBlock] = await Promise.all([
      provider.getBlock('finalized'),
      provider.getBlock(blockNumber),
    ]);
    if (!finalized || !includedBlock?.hash || !receipt.blockHash ||
        includedBlock.hash.toLowerCase() !== String(receipt.blockHash).toLowerCase()) {
      throw new Error('AVALANCHE_RECEIPT_BLOCK_HASH_UNVERIFIED');
    }
    const finalizedBlockNumber = Number(finalized.number);
    if (!Number.isSafeInteger(finalizedBlockNumber)) throw new Error('AVALANCHE_FINALIZED_HEIGHT_UNAVAILABLE');
    if (blockNumber > finalizedBlockNumber) {
      return { status: 'PENDING_FINALITY', transactionHash: expected.transactionHash, blockNumber, finalizedBlockNumber };
    }

    if (String(transaction.from).toLowerCase() !== expected.from.toLowerCase()) throw new Error('AVALANCHE_SENDER_MISMATCH');
    let settledFrom: string;
    let settledTo: string;
    let settledAmount: bigint;
    if (expected.tokenAddress) {
      if (!transaction.to || transaction.to.toLowerCase() !== expected.tokenAddress.toLowerCase()) {
        throw new Error('AVALANCHE_TOKEN_CONTRACT_MISMATCH');
      }
      let calldata: ReturnType<typeof TRANSFER_INTERFACE.decodeFunctionData>;
      try {
        calldata = TRANSFER_INTERFACE.decodeFunctionData('transfer', (transaction as any).data);
      } catch {
        throw new Error('AVALANCHE_TOKEN_CALLDATA_INVALID');
      }
      if (String(calldata[0]).toLowerCase() !== expected.to.toLowerCase() ||
          BigInt(calldata[1]).toString() !== expected.amountRaw || BigInt((transaction as any).value ?? 0) !== 0n) {
        throw new Error('AVALANCHE_TOKEN_CALLDATA_MISMATCH');
      }
      const matching = receipt.logs.flatMap((log: any) => {
        if (String(log.address).toLowerCase() !== expected.tokenAddress!.toLowerCase()) return [];
        try {
          const parsed = TRANSFER_INTERFACE.parseLog({ topics: log.topics, data: log.data });
          return parsed ? [{ from: String(parsed.args.from), to: String(parsed.args.to), value: BigInt(parsed.args.value) }] : [];
        } catch { return []; }
      }).filter((event: { from: string; to: string; value: bigint }) =>
        event.from.toLowerCase() === expected.from.toLowerCase() &&
        event.to.toLowerCase() === expected.to.toLowerCase() &&
        event.value === BigInt(expected.amountRaw)
      );
      if (matching.length !== 1) throw new Error('AVALANCHE_TOKEN_TRANSFER_EVENT_MISMATCH');
      settledFrom = matching[0].from;
      settledTo = matching[0].to;
      settledAmount = matching[0].value;
    } else {
      if (!transaction.to || transaction.to.toLowerCase() !== expected.to.toLowerCase() ||
          BigInt(transaction.value) !== BigInt(expected.amountRaw)) throw new Error('AVALANCHE_NATIVE_TRANSFER_MISMATCH');
      settledFrom = String(transaction.from);
      settledTo = String(transaction.to);
      settledAmount = BigInt(transaction.value);
    }

    return {
      status: 'SETTLED', transactionHash: expected.transactionHash, chainId: 43114, blockNumber,
      blockHash: String(receipt.blockHash), from: settledFrom, to: settledTo,
      amountRaw: settledAmount.toString(), tokenAddress: expected.tokenAddress || null,
      gasUsed: BigInt(receipt.gasUsed).toString(),
      effectiveGasPrice: receipt.gasPrice == null ? null : BigInt(receipt.gasPrice).toString(),
      evidence: 'EVM_RECEIPT_AND_FINALIZED_BLOCK', verifiedAt: new Date().toISOString(),
    };
  } finally {
    provider.destroy();
  }
}
