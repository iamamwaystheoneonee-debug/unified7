import type { ProviderSettlementEvidence } from './trust-provider.js';

type ExpectedCircleTransfer = {
  walletId: string;
  refId: string;
  blockchain: string;
  tokenId: string;
  amount: string;
  destinationAddress: string;
};

type CircleSettlementEvidence = ProviderSettlementEvidence & {
  evidence: ExpectedCircleTransfer & { txHash: string };
};

const EVM_MAINNETS = new Set(['ETH', 'AVAX', 'MATIC', 'ARB', 'BASE', 'OP', 'UNI']);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const HASH = /^0x[0-9a-f]{64}$/i;
const PENDING = new Set(['INITIATED', 'CLEARED', 'QUEUED', 'SENT', 'STUCK', 'CONFIRMED']);
const TERMINAL_FAILURE = new Set(['FAILED', 'DENIED', 'CANCELLED']);
const TRANSACTIONS = 'https://api.circle.com/v1/w3s/transactions';

function decimal(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 80 || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  return value.replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

async function getCircleData(url: URL, apiKey: string, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  try {
    const response = await fetcher(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      const body = await response.json();
      if (body?.data && typeof body.data === 'object' && !Array.isArray(body.data)) return body.data;
    }
  } catch {
    // Keep credential and provider response details out of caller-visible errors.
  }
  throw new Error('CIRCLE_SETTLEMENT_LOOKUP_FAILED');
}

/** Read a recorded outbound Circle transfer using its unique application refId.
 * The result reflects Circle's authenticated API and does not query a chain RPC.
 */
export async function lookupCircleWalletSettlement({
  apiKey, fetcher = fetch, ...expected
}: ExpectedCircleTransfer & { apiKey: string; fetcher?: typeof fetch }): Promise<CircleSettlementEvidence | null> {
  const amount = decimal(expected.amount);
  if (!apiKey.trim() || !UUID.test(expected.walletId) || !UUID.test(expected.tokenId) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(expected.refId) || !EVM_MAINNETS.has(expected.blockchain) ||
      !ADDRESS.test(expected.destinationAddress) || amount === null || amount === '0') {
    throw new Error('CIRCLE_SETTLEMENT_INVALID_EXPECTATION');
  }

  const listUrl = new URL(TRANSACTIONS);
  listUrl.searchParams.set('walletIds', expected.walletId);
  listUrl.searchParams.set('refId', expected.refId);
  listUrl.searchParams.set('includeAll', 'true');
  listUrl.searchParams.set('pageSize', '2');
  const { transactions } = await getCircleData(listUrl, apiKey, fetcher);
  if (!Array.isArray(transactions)) throw new Error('CIRCLE_SETTLEMENT_LOOKUP_FAILED');
  if (transactions.length === 0) return null;
  if (transactions.length > 1) throw new Error('CIRCLE_SETTLEMENT_AMBIGUOUS');
  const id = transactions[0]?.id;
  if (typeof id !== 'string' || !UUID.test(id)) throw new Error('CIRCLE_SETTLEMENT_MISMATCH');

  const data = await getCircleData(new URL(`${TRANSACTIONS}/${id}`), apiKey, fetcher);
  const transaction = data.transaction as Record<string, unknown> | undefined;
  if (!transaction || transaction.id !== id || transaction.refId !== expected.refId ||
      transaction.walletId !== expected.walletId || transaction.tokenId !== expected.tokenId ||
      transaction.blockchain !== expected.blockchain || transaction.operation !== 'TRANSFER' ||
      transaction.transactionType !== 'OUTBOUND' || transaction.custodyType !== 'DEVELOPER' ||
      typeof transaction.destinationAddress !== 'string' ||
      transaction.destinationAddress.toLowerCase() !== expected.destinationAddress.toLowerCase() ||
      !Array.isArray(transaction.amounts) || transaction.amounts.length !== 1 ||
      decimal(transaction.amounts[0]) !== amount) {
    throw new Error('CIRCLE_SETTLEMENT_MISMATCH');
  }
  if (typeof transaction.state === 'string' && PENDING.has(transaction.state)) {
    throw new Error('CIRCLE_SETTLEMENT_PENDING');
  }
  if (typeof transaction.state === 'string' && TERMINAL_FAILURE.has(transaction.state)) {
    throw new Error('CIRCLE_SETTLEMENT_UNSETTLED');
  }
  const { txHash, updateDate } = transaction;
  if (transaction.state !== 'COMPLETE' || typeof txHash !== 'string' || !HASH.test(txHash) ||
      typeof updateDate !== 'string' || !Number.isFinite(Date.parse(updateDate))) {
    throw new Error('CIRCLE_SETTLEMENT_MISMATCH');
  }
  return {
    provider: 'Circle',
    reference: id,
    status: 'settled',
    settledAt: new Date(updateDate).toISOString(),
    evidence: {
      walletId: expected.walletId,
      refId: expected.refId,
      blockchain: expected.blockchain,
      tokenId: expected.tokenId,
      amount,
      destinationAddress: expected.destinationAddress,
      txHash,
    },
  };
}
