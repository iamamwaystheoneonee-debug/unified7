import { Pool } from 'pg';

async function main() {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    console.error('[POSTGRES CHECK] DATABASE_URL is not configured. No connection attempted.');
    process.exit(2);
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: true } : undefined,
    max: 1,
    connectionTimeoutMillis: 8000,
    application_name: 'unified7-storage-readiness-check'
  });

  try {
    const health = await pool.query<{ now: Date }>('SELECT NOW() AS now');
    const schema = await pool.query<{ table_name: string | null }>(
      "SELECT to_regclass('public.unified7_ledger_snapshots')::text AS table_name"
    );
    console.log('[POSTGRES CHECK] Connection: OK');
    console.log(`[POSTGRES CHECK] Database time: ${health.rows[0].now.toISOString()}`);
    console.log(`[POSTGRES CHECK] Snapshot table: ${schema.rows[0].table_name ? 'PRESENT' : 'NOT_APPLIED'}`);
    console.log('[POSTGRES CHECK] Read-only check completed; no records were created, changed, or deleted.');
    if (!schema.rows[0].table_name) process.exitCode = 3;
  } catch (error) {
    console.error('[POSTGRES CHECK] Connection/schema check failed. No writes were attempted.');
    console.error(error instanceof Error ? error.message : 'Unknown database error');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[POSTGRES CHECK] Unexpected check failure.');
  console.error(error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
