/**
 * Reuses the app's configured PostgreSQL connection for the isolated,
 * append-only asset observation table. No new credentials are generated.
 *
 * Prefer ASSET_OBSERVATIONS_DATABASE_URL when observations are provisioned
 * in a dedicated database; DATABASE_URL is accepted for an existing managed
 * PostgreSQL deployment where the migration has been reviewed and applied.
 */
import { Pool } from 'pg';
import type { ObservationDbPool } from './asset-observation-store';
import type { QueuePool } from './asset-sync-queue';

let pool: Pool | null = null;
let initialized = false;

export function createAssetObservationPool(): (ObservationDbPool & QueuePool) | null {
  if (initialized) return pool as unknown as (ObservationDbPool & QueuePool) | null;
  initialized = true;

  const connectionString = String(
    process.env.ASSET_OBSERVATIONS_DATABASE_URL || process.env.DATABASE_URL || ''
  ).trim();

  if (!connectionString) return null;

  pool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    application_name: 'unified7-asset-observations'
  });

  pool.on('error', (error) => {
    console.error('[ASSET_OBSERVATION_POOL_ERROR]', {
      code: String((error as any)?.code || 'DATABASE_POOL_ERROR')
    });
  });

  return pool as unknown as (ObservationDbPool & QueuePool);
}
