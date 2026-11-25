/**
 * Append-only PostgreSQL persistence for read-only chain observations.
 *
 * This store is deliberately separate from the financial ledger. It never
 * changes balances, wallet records, transactions, or signing configuration.
 * The caller must supply the authenticated session principal's user ID.
 */
import type { EvmBalanceObservation, EvmChainScanResult } from './multi-chain-watch-sync';

export interface ObservationQueryResult {
  rowCount: number | null;
}
export interface ObservationDbClient {
  query(sql: string, values?: unknown[]): Promise<ObservationQueryResult>;
  release(): void;
}
export interface ObservationDbPool {
  connect(): Promise<ObservationDbClient>;
}

export interface PersistedObservationBatch {
  inserted: number;
  duplicates: number;
  attempted: number;
}

const SUPPORTED_CHAINS = new Set([1, 10, 42161, 8453]);
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const BLOCK_HASH = /^0x[a-fA-F0-9]{64}$/;
const RAW_INTEGER = /^(0|[1-9][0-9]*)$/;

function validateUserId(userId: string): string {
  const normalized = String(userId || '').trim();
  if (!normalized || normalized.length > 128) {
    throw new Error('AUTHENTICATED_USER_ID_REQUIRED');
  }
  return normalized;
}

function formatRawAmount(rawAmount: string, decimals: number): string {
  const digits = rawAmount.padStart(decimals + 1, '0');
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals).replace(/^0+(?=\\d)/, '');
  const fraction = digits.slice(-decimals).replace(/0+$/, '');
  return fraction ? whole + '.' + fraction : whole;
}

function validateObservation(result: EvmChainScanResult, item: EvmBalanceObservation): void {
  if (!SUPPORTED_CHAINS.has(item.chainId) || item.chainId !== result.chainId) {
    throw new Error('OBSERVATION_CHAIN_MISMATCH');
  }
  if (!EVM_ADDRESS.test(item.address) ||
      (item.contractAddress !== null && !EVM_ADDRESS.test(item.contractAddress))) {
    throw new Error('OBSERVATION_ADDRESS_INVALID');
  }
  if (!item.addressId || item.addressId.length > 256 ||
      !/^[A-Z0-9._-]{2,32}$/.test(item.asset) ||
      !RAW_INTEGER.test(item.rawAmount) ||
      !Number.isInteger(item.decimals) || item.decimals < 0 || item.decimals > 255 ||
      !Number.isSafeInteger(item.blockNumber) || item.blockNumber < 0 ||
      !BLOCK_HASH.test(item.blockHash) ||
      !Number.isSafeInteger(item.blockTimestamp) || item.blockTimestamp < 0 ||
      !Number.isFinite(Date.parse(item.providerObservedAt)) ||
      !/^\\d+(\\.\\d+)?$/.test(item.formattedAmount) ||
      item.formattedAmount !== formatRawAmount(item.rawAmount, item.decimals) ||
      !['IMPORTED_REGISTRY_UNVERIFIED', 'AUTHENTICATED_USER_WALLET_RECORD', 'USER_WALLET_AND_IMPORTED_REGISTRY'].includes(item.addressEvidence) ||
      item.evidence !== 'RPC_READ_AT_BLOCK') {
    throw new Error('OBSERVATION_PAYLOAD_INVALID');
  }
}

export function createAssetObservationStore(pool: ObservationDbPool) {
  return {
    async persist(userIdInput: string, results: EvmChainScanResult[]): Promise<PersistedObservationBatch> {
      const userId = validateUserId(userIdInput);
      if (!Array.isArray(results)) throw new Error('SCAN_RESULTS_REQUIRED');

      const rows: EvmBalanceObservation[] = [];
      for (const result of results) {
        if (!SUPPORTED_CHAINS.has(result.chainId) || !Array.isArray(result.observations)) {
          throw new Error('SCAN_RESULT_INVALID');
        }
        for (const observation of result.observations) {
          validateObservation(result, observation);
          rows.push(observation);
        }
      }

      if (rows.length === 0) return { inserted: 0, duplicates: 0, attempted: 0 };

      const client = await pool.connect();
      let inserted = 0;
      try {
        await client.query('BEGIN');
        // Transaction-local tenant context prevents pooled-connection leakage.
        await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
        for (const item of rows) {
          const assetKey = item.contractAddress
            ? item.contractAddress.toLowerCase()
            : 'native:' + item.asset.toLowerCase();
          const response = await client.query(
            `INSERT INTO asset_balance_observations (
              user_id, chain_id, chain_name, address_id, address, asset_symbol,
              asset_key, contract_address, decimals, raw_amount, formatted_amount,
              block_number, block_hash, block_timestamp, provider_observed_at,
              evidence, address_evidence
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
              $15::timestamptz, $16, $17
            )
            ON CONFLICT (user_id, chain_id, address_id, asset_key, block_number, block_hash)
            DO NOTHING`,
            [
              userId, item.chainId, item.chainName, item.addressId, item.address.toLowerCase(),
              item.asset, assetKey, item.contractAddress?.toLowerCase() ?? null,
              item.decimals, item.rawAmount, item.formattedAmount, item.blockNumber,
              item.blockHash.toLowerCase(), item.blockTimestamp, item.providerObservedAt,
              item.evidence, item.addressEvidence
            ]
          );
          inserted += response.rowCount ?? 0;
        }
        await client.query('COMMIT');
        return { inserted, duplicates: rows.length - inserted, attempted: rows.length };
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* retain original failure */ }
        throw error;
      } finally {
        client.release();
      }
    }
  };
}
