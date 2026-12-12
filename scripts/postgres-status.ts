import { checkPostgres } from '../src/db/postgres.js';

async function main() {
  if (!String(process.env.UNIFIED7_DATABASE_URL || process.env.DATABASE_URL || '').trim()) {
    console.log(JSON.stringify({
      configured: false,
      connected: false,
      mode: 'json-ledger-remains-authoritative',
      message: 'Set UNIFIED7_DATABASE_URL or DATABASE_URL to check an owner-controlled PostgreSQL instance.'
    }, null, 2));
    return;
  }

  try {
    const result = await checkPostgres();
    console.log(JSON.stringify({
      configured: true,
      connected: result.ok,
      serverTime: result.serverTime,
      schema: 'unified7',
      mode: 'connectivity-check-only'
    }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({
      configured: true,
      connected: false,
      error: error instanceof Error ? error.message : 'Unknown PostgreSQL connection error'
    }, null, 2));
    process.exitCode = 1;
  }
}

main();
