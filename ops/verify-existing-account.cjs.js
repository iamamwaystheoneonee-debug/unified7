// Read the existing encrypted snapshot only. Never import the bootstrapping ledger singleton.
import { PostgresLedger } from '../src/db/postgres-ledger.js';

export function verifyExistingAccount(env, read) {
  const email = env.UNIFIED7_EXISTING_ACCOUNT_EMAIL?.trim().toLowerCase();
  const id = env.UNIFIED7_EXISTING_ACCOUNT_ID?.trim();
  if (!email || env.SOVEREIGN_LEDGER_BACKEND !== 'postgres' ||
      !env.DATABASE_URL?.trim() || env.DISABLE_DEFAULT_OWNER_BOOTSTRAP !== 'true' ||
      env.UNIFIED7_PUBLIC_RECOVERY !== 'false' ||
      Object.keys(env).some(k => k.startsWith('BOOTSTRAP_ADMIN_') && env[k])) {
    throw new Error('ACCOUNT_CONFIGURATION_REQUIRED');
  }
  const state = JSON.parse(read());
  if (!['users','wallets','transactions','auditLogs','yieldDestinations'].every(k => Array.isArray(state?.[k]))) {
    throw new Error('INVALID_LEDGER');
  }
  const matches = state.users.filter(u => u?.email?.trim().toLowerCase() === email);
  const user = matches[0];
  if (matches.length !== 1 || (id && user.id !== id) || user.email?.trim().toLowerCase() !== email ||
      ![user.salt,user.passwordHash].every(value => typeof value === 'string' && value.trim())) {
    throw new Error('ACCOUNT_MISMATCH');
  }
}

export function checkRuntime() {
  try {
    verifyExistingAccount(process.env, () => new PostgresLedger().read());
  } catch (error) {
    // Only emit fixed reason codes; never leak database errors, URLs, account fields, or credentials.
    const reason = error instanceof Error && /^[A-Z][A-Z0-9_]{0,79}$/.test(error.message)
      ? error.message
      : 'UNCLASSIFIED';
    console.error(`Account startup blocked (reason=${reason}). Check private identity binding, bootstrap settings and encrypted ledger readback.`);
    process.exitCode = 1;
  }
}
