import { Pool, type PoolConfig } from 'pg';

let pool: Pool | null = null;

/**
 * PostgreSQL is an optional, explicitly configured persistence service.
 * Importing this module never connects and never changes the current JSON ledger.
 */
export function getPostgresConfig(env: NodeJS.ProcessEnv = process.env): PoolConfig {
  const connectionString = String(env.UNIFIED7_DATABASE_URL || env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new Error('PostgreSQL is not configured: set UNIFIED7_DATABASE_URL or DATABASE_URL.');
  }

  const max = Number.parseInt(String(env.UNIFIED7_PG_POOL_MAX || '5'), 10);
  if (!Number.isInteger(max) || max < 1 || max > 20) {
    throw new Error('UNIFIED7_PG_POOL_MAX must be an integer between 1 and 20.');
  }

  const sslMode = String(env.PGSSLMODE || '').toLowerCase();
  const ssl = sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full'
    ? { rejectUnauthorized: sslMode !== 'require' }
    : undefined;

  return {
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'unified7',
    ...(ssl ? { ssl } : {})
  };
}

export function getPostgresPool(): Pool {
  if (!pool) pool = new Pool(getPostgresConfig());
  return pool;
}

export async function checkPostgres(): Promise<{ ok: true; serverTime: string }> {
  const result = await getPostgresPool().query<{ server_time: Date }>(
    'SELECT now() AS server_time'
  );
  return { ok: true, serverTime: result.rows[0].server_time.toISOString() };
}

export async function closePostgresPool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
