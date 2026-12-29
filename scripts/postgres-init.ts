import fs from 'node:fs/promises';
import path from 'node:path';
import { getPostgresPool, closePostgresPool } from '../src/db/postgres.js';

async function main() {
  if (process.env.UNIFIED7_ALLOW_POSTGRES_SCHEMA_INIT !== 'YES') {
    throw new Error('Refusing schema initialization. Set UNIFIED7_ALLOW_POSTGRES_SCHEMA_INIT=YES for an explicitly approved empty/target database.');
  }

  const schemaPath = path.resolve(process.cwd(), 'ops/database/postgres-schema.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf8');
  const client = await getPostgresPool().connect();

  try {
    await client.query('BEGIN');
    await client.query(schemaSql);
    await client.query('COMMIT');
    console.log('UNIFIED7 PostgreSQL schema initialized. Existing JSON ledger was not read, copied, or modified.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await closePostgresPool();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'PostgreSQL initialization failed');
  process.exitCode = 1;
});
