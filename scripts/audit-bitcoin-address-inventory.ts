import * as bitcoin from 'bitcoinjs-lib';

type CandidateClass =
  | 'U6_NAMED_PERSONAL_WALLET_CLAIM'
  | 'USER_SUPPLIED_PRIOR_AUDIT_ADDRESS';

type InventoryCandidate = {
  label: string;
  address: string;
  source: string;
  classification: CandidateClass;
};

type ProviderResult = {
  provider: string;
  checkedAt: string;
  tipHeight: number | null;
  tipHash: string | null;
  confirmedUtxoCount: number;
  unconfirmedUtxoCount: number;
  confirmedUtxoSumSats: number | null;
  confirmedAddressBalanceSats: number | null;
  confirmedOutpoints: string[];
  unconfirmedBalanceSats: number | null;
  error: string | null;
};

const CANDIDATES: InventoryCandidate[] = [
  {
    label: 'UNIFIED6 named personal Bitcoin wallet',
    address: 'bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd',
    source: 'UNIFIED6 src/data/github-unified6-data.ts, addr-btc-personal',
    classification: 'U6_NAMED_PERSONAL_WALLET_CLAIM'
  },
  {
    label: 'Address from prior user-supplied UTXO audit',
    address: '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ',
    source: 'Prior user-supplied UTXO audit report; not registered as an owned wallet',
    classification: 'USER_SUPPLIED_PRIOR_AUDIT_ADDRESS'
  }
];

const QUARANTINED_HISTORY = [
  {
    label: 'UNIFIED6 cold reserve claim',
    address: 'bc1qz8w9j7k6m5n4p3r2t1v0x9y8z7w6v5u',
    reason: 'Invalid Bitcoin mainnet Bech32 checksum; not queried.'
  },
  {
    label: 'UNIFIED7 audit-ledger fallback',
    address: 'bc1q9rny26szrgl26u64mdg0cuhvpt2p77jwh792ka',
    reason: 'Invalid Bitcoin mainnet Bech32 checksum; not queried.'
  },
  {
    label: 'UNIFIED6 UAT test destination',
    address: 'bc1q8dcdbbd5d63c14fcc0422755459e9640fabc0749test',
    reason: 'Invalid Bitcoin mainnet Bech32 checksum; not queried.'
  },
  {
    label: 'Retired UNIFIED7 placeholder',
    address: 'bc1q9057184275marcel001',
    reason: 'Invalid Bech32 length/checksum; not queried.'
  },
  {
    label: 'Historical prohibited scam address',
    address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    reason: 'Excluded from user/vault inventory due to public law-enforcement attribution; not queried.'
  }
];

const PROVIDERS = [
  { name: 'mempool.space Esplora', baseUrl: 'https://mempool.space/api' },
  { name: 'Blockstream Esplora', baseUrl: 'https://blockstream.info/api' }
] as const;

function toSafeSats(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ${label}; expected a non-negative integer number of satoshis.`);
  }
  return value;
}

function toSafeBalance(funded: unknown, spent: unknown): number {
  const fundedSats = toSafeSats(funded, 'funded_txo_sum');
  const spentSats = toSafeSats(spent, 'spent_txo_sum');
  if (spentSats > fundedSats) throw new Error('Address statistics report spent outputs greater than funded outputs.');
  return fundedSats - spentSats;
}

async function fetchWithTimeout(url: string, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json, text/plain' },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function queryProvider(
  provider: typeof PROVIDERS[number],
  address: string
): Promise<ProviderResult> {
  const result: ProviderResult = {
    provider: provider.name,
    checkedAt: new Date().toISOString(),
    tipHeight: null,
    tipHash: null,
    confirmedUtxoCount: 0,
    unconfirmedUtxoCount: 0,
    confirmedUtxoSumSats: null,
    confirmedAddressBalanceSats: null,
    confirmedOutpoints: [],
    unconfirmedBalanceSats: null,
    error: null
  };

  try {
    const base = provider.baseUrl.replace(/\/$/, '');
    const [heightResponse, hashResponse, utxoResponse, addressResponse] = await Promise.all([
      fetchWithTimeout(`${base}/blocks/tip/height`),
      fetchWithTimeout(`${base}/blocks/tip/hash`),
      fetchWithTimeout(`${base}/address/${encodeURIComponent(address)}/utxo`),
      fetchWithTimeout(`${base}/address/${encodeURIComponent(address)}`)
    ]);

    const responses = [
      ['tip height', heightResponse],
      ['tip hash', hashResponse],
      ['UTXO set', utxoResponse],
      ['address statistics', addressResponse]
    ] as const;
    for (const [label, response] of responses) {
      if (!response.ok) throw new Error(`${label} request failed with HTTP ${response.status}`);
    }

    const [heightText, hashText, utxos, stats] = await Promise.all([
      heightResponse.text(),
      hashResponse.text(),
      utxoResponse.json() as Promise<any[]>,
      addressResponse.json() as Promise<any>
    ]);

    const tipHeight = Number(heightText.trim());
    const tipHash = hashText.trim().toLowerCase();
    if (!Number.isSafeInteger(tipHeight) || tipHeight <= 0) throw new Error('Invalid provider tip height.');
    if (!/^[a-f0-9]{64}$/.test(tipHash)) throw new Error('Invalid provider tip block hash.');
    if (!Array.isArray(utxos) || !stats?.chain_stats) throw new Error('Malformed provider address response.');

    let confirmedSum = 0n;
    let unconfirmedSum = 0n;
    const confirmedOutpoints: string[] = [];
    const seen = new Set<string>();
    let confirmedCount = 0;
    let unconfirmedCount = 0;

    for (const utxo of utxos) {
      if (!utxo || typeof utxo.txid !== 'string' || !/^[a-f0-9]{64}$/i.test(utxo.txid)) {
        throw new Error('Provider returned a malformed UTXO txid.');
      }
      if (!Number.isSafeInteger(utxo.vout) || utxo.vout < 0) throw new Error('Provider returned an invalid UTXO output index.');
      const value = toSafeSats(utxo.value, 'UTXO value');
      const outpoint = `${utxo.txid.toLowerCase()}:${utxo.vout}`;
      if (seen.has(outpoint)) throw new Error(`Provider returned duplicate outpoint ${outpoint}.`);
      seen.add(outpoint);

      if (utxo.status?.confirmed === true) {
        if (!Number.isSafeInteger(utxo.status.block_height) || utxo.status.block_height <= 0) {
          throw new Error('Provider marked a UTXO confirmed without a valid block height.');
        }
        confirmedCount += 1;
        confirmedSum += BigInt(value);
        confirmedOutpoints.push(outpoint);
      } else {
        unconfirmedCount += 1;
        unconfirmedSum += BigInt(value);
      }
    }

    const confirmedUtxoSumSats = Number(confirmedSum);
    const unconfirmedBalanceSats = Number(unconfirmedSum);
    if (!Number.isSafeInteger(confirmedUtxoSumSats) || !Number.isSafeInteger(unconfirmedBalanceSats)) {
      throw new Error('Provider UTXO total exceeds JavaScript safe integer range.');
    }

    result.tipHeight = tipHeight;
    result.tipHash = tipHash;
    result.confirmedUtxoCount = confirmedCount;
    result.unconfirmedUtxoCount = unconfirmedCount;
    result.confirmedUtxoSumSats = confirmedUtxoSumSats;
    result.confirmedAddressBalanceSats = toSafeBalance(
      stats.chain_stats.funded_txo_sum,
      stats.chain_stats.spent_txo_sum
    );
    result.confirmedOutpoints = confirmedOutpoints.sort();
    result.unconfirmedBalanceSats = unconfirmedBalanceSats;

    if (result.confirmedUtxoSumSats !== result.confirmedAddressBalanceSats) {
      throw new Error('Confirmed UTXO sum does not equal the provider confirmed address balance.');
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : 'Unknown provider error';
  }

  return result;
}

function compareProviders(results: ProviderResult[]) {
  const successful = results.filter(r => !r.error);
  if (successful.length === 0) return 'UNAVAILABLE';
  if (successful.length === 1) return 'PARTIAL_PROVIDER_DATA';
  const [a, b] = successful;
  const consistent =
    a.tipHash === b.tipHash &&
    a.confirmedAddressBalanceSats === b.confirmedAddressBalanceSats &&
    a.confirmedUtxoSumSats === b.confirmedUtxoSumSats &&
    JSON.stringify(a.confirmedOutpoints) === JSON.stringify(b.confirmedOutpoints);
  return consistent ? 'PROVIDER_CONSISTENT' : 'PROVIDER_DISAGREEMENT';
}

async function main() {
  const report = {
    reportType: 'READ_ONLY_BITCOIN_ADDRESS_INVENTORY',
    generatedAt: new Date().toISOString(),
    evidenceClass: 'PUBLIC_BLOCKCHAIN_DATA_ONLY',
    ownershipConclusion: 'NOT_ESTABLISHED — public address activity does not prove private-key control or custody ownership',
    candidates: [] as any[],
    quarantinedHistory: QUARANTINED_HISTORY,
    safety: {
      signedTransaction: false,
      utxoReservation: false,
      broadcast: false,
      ledgerMutation: false,
      keyAccess: false
    }
  };

  for (const candidate of CANDIDATES) {
    let addressValid = true;
    let validationError: string | null = null;
    try {
      bitcoin.address.toOutputScript(candidate.address, bitcoin.networks.bitcoin);
    } catch (error) {
      addressValid = false;
      validationError = error instanceof Error ? error.message : 'Invalid Bitcoin mainnet address';
    }

    if (!addressValid) {
      report.candidates.push({
        ...candidate,
        addressValid,
        validationError,
        comparisonStatus: 'INVALID_ADDRESS_NOT_QUERIED',
        providers: []
      });
      continue;
    }

    const providers = await Promise.all(
      PROVIDERS.map(provider => queryProvider(provider, candidate.address))
    );

    report.candidates.push({
      ...candidate,
      addressValid,
      comparisonStatus: compareProviders(providers),
      providers
    });
  }

  console.log(JSON.stringify(report, null, 2));
  console.log('\nReminder: public blockchain data does not establish who controls an address.');
}

main().catch(error => {
  console.error('Bitcoin address inventory failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
