import { memoryStatus } from '../src/lib/avery-memory.js';
import { db, type DBWallet } from '../src/db/ledger.js';
import { getPostgresPool } from '../src/db/postgres.js';
import { evaluateSovereignOwnerBinding } from '../src/lib/owner-binding.js';
import { KNOWN_SECRET_KEYS, secretsManager } from '../src/lib/secrets-manager.js';
import { reconcileOwnerReadiness, operationalCredentialReferences, OPERATIONAL_CREDENTIAL_GROUPS } from '../src/lib/owner-readiness.js';

// Only pass the principal attached by requireAuth. No client-selected owner,
// address, credential, conversation, or provider identifier leaves this function.
export async function ownerSync(user: any): Promise<Record<string, string>> {
  const owner: unknown = user?.id;
  if (typeof owner !== 'string' || !owner.trim() || owner.length > 255) {
    throw new Error('AUTHENTICATED_OWNER_REQUIRED');
  }
  const mfa = user.mfa === true;
  const result: Record<string, string> = {
    ...reconcileOwnerReadiness({
      mfa,
      binding: evaluateSovereignOwnerBinding(user),
      catalog: operationalCredentialReferences(KNOWN_SECRET_KEYS),
      groups: OPERATIONAL_CREDENTIAL_GROUPS,
      // The existing startup/provider paths load approved operational settings.
      // Inspect presence only; never fetch, copy, or log secret values here.
      isConfigured: key => secretsManager.hasLoadedOperationalSetting(key)
    }),
    session: 'authenticated',
    sessionMfa: mfa ? 'verified' : 'unverified',
    settings: 'unknown',
    preferences: 'unknown (voice preferences are browser-local)',
    encryptedMemory: mfa ? 'unknown (encrypted history left unopened)' : 'MFA required',
    ledgerHistory: mfa ? 'unknown' : 'MFA required',
    learnedSkills: 'unknown',
    voiceEnrollment: 'unknown',
    walletReferences: 'unknown',
    googleSignIn: process.env.GOOGLE_CLIENT_ID?.trim() && !process.env.GOOGLE_CLIENT_ID.includes('placeholder')
      ? 'client configured, OAuth grants unverified' : 'client unavailable',
    ledgerBackend: process.env.SOVEREIGN_LEDGER_BACKEND === 'postgres' ? 'PostgreSQL configured' : 'file or unconfirmed',
    providerReferences: mfa ? 'unknown' : 'MFA required',
    trustMesh: mfa ? 'unknown' : 'MFA required',
  };

  try {
    const wallets: DBWallet[] = db.execute('SELECT * FROM wallets WHERE user_id = ?', [owner]);
    if (Array.isArray(wallets) && wallets.every(wallet => wallet.userId === owner)) {
      const addressed = wallets.filter(wallet => [
        wallet.publicAddressEthereum, wallet.publicAddressBitcoin, wallet.publicAddressSolana
      ].some(value => typeof value === 'string' && value.trim())).length;
      result.walletReferences = `${wallets.length} wallet records, ${addressed} with public addresses`;
    }
  } catch {
    // A failed read must never appear as an empty portfolio.
  }

  try {
    const [account] = db.execute('SELECT * FROM users WHERE id = ?', [owner]);
    if (account?.id === owner && ['live','sandbox'].includes(account.productionMode)) {
      result.settings = 'Account mode ' + account.productionMode;
    }
  } catch { /* Preserve unknown status. */ }

  // Match the MFA requirement on /api/v1/trust/grants. Count references only.
  if (!mfa) return result;
  result.encryptedMemory = await memoryStatus(owner).catch(() => 'metadata unavailable');
  try {
    const rows = db.getState().transactions;
    if (Array.isArray(rows)) result.ledgerHistory = rows.filter((row:any) => row.userId === owner).length + ' transaction records';
  } catch { /* Unavailable history is different from zero records. */ }
  try {
    const grantQuery = { query_timeout: 5000, text: `SELECT count(*)::text AS total,
              count(*) FILTER (WHERE state='ACTIVE' AND revoked_at IS NULL AND expires_at > now())::text AS active,
              count(DISTINCT (provider, provider_connection_id))::text AS connections
         FROM public.unified7_trust_grant WHERE subject_id=$1`, values: [owner] };
    const { rows } = await getPostgresPool().query<{ total: string; active: string; connections: string }>(grantQuery);
    const counts = rows[0];
    if (counts && [counts.total, counts.active, counts.connections].every(n => /^\d+$/.test(n))) {
      result.trustMesh = `${counts.total} grants, ${counts.active} active and unexpired`;
      result.providerReferences = `${counts.connections} historical or current grant connections`;
    }
  } catch {
    // Grant storage may be unavailable. No authorization is inferred.
  }
  return result;
}
