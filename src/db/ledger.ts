import { PostgresLedger } from './postgres-ledger.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { EncryptedStorage } from '../lib/encrypted-db.js';
import { encryptTotpSecret } from '../lib/auth-security.js';
import { publicWatchAddressIdentity } from '../lib/public-watch-address-identity.js';
import { preparedTermuxOwnerLedgerPath, readExistingRegularFile } from '../../ops/termux/termux-startup-config.cjs';

// Types for the Relational Schema
export interface DBUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  twoFactorSecret: string;
  twoFactorEnabled: boolean;
  pendingTwoFactorSecret?: string;
  pendingTwoFactorExpiresAt?: number;
  twoFactorLastCounter?: number;
  loginEmailMfaChallenge?: {
    id: string;
    codeHash: string;
    createdAt: number;
    expiresAt: number;
    attempts: number;
  };
  mfaFailureCount?: number;
  mfaFailureWindowStartedAt?: number;
  mfaLockedUntil?: number;
  mfaVersion?: number;
  kycLevel: number;
  citizenship: string;
  identityLocked: boolean;
  productionMode: 'sandbox' | 'live';
  blockchainLinked: boolean;
  lockedToEmail: string;
  lockedAt: string;
  // KYC Information
  kycFullName?: string;
  kycAddress?: string;
  kycCity?: string;
  kycState?: string;
  kycProvince?: string;
  kycPostalCode?: string;
  kycTaxId?: string;
  kycPhone?: string;
  kycVerifiedAt?: string;
}

export interface DBWallet {
  id: string;
  userId: string;
  assetSymbol: string;
  balance: number;
  publicAddressEthereum: string;
  publicAddressBitcoin: string;
  publicAddressSolana?: string;
  identityLocked: boolean;
  productionMode: 'sandbox' | 'live';
  blockchainLinked: boolean;
  lockedToEmail: string;
  lockedAt: string;
}

export interface DBTransaction {
  id: string;
  userId: string;
  type: 'BUY' | 'SELL' | 'CONVERT' | 'EARN' | 'SEND' | 'RECEIVE' | 'WISE_WITHDRAWAL';
  assetSymbol: string;
  amount: number;
  fiatAmount: number;
  timestamp: number;
  details: string;
  hash: string;
  status: 'pending' | 'completed' | 'failed' | 'processing' | 'settled';
  ledgerDebit: string;
  ledgerCredit: string;
  // Wise withdrawal fields (optional, populated only for WISE_WITHDRAWAL type)
  wiseTransferId?: string;
  bankRouting?: string;
  bankAccount?: string;
  recipientName?: string;
  wiseProfileId?: string;
  wiseRecipientId?: string;
  wiseClearedAt?: string;
}

export interface DBAuditLog {
  id: string;
  userId: string;
  action: string;
  timestamp: number;
  ipAddress: string;
  status: 'success' | 'failure';
  details: string;
}

export interface DBBankAccount {
  id: string;
  userId: string;
  accountName: string;
  bankName: string;
  accountType: string;
  routingNumber?: string;
  accountNumber?: string;
  transitNumber?: string;
  institutionNumber?: string;
  swiftCode?: string;
  bankIdCode?: string;
  intermediaryBankName?: string;
  intermediaryCreditAccount?: string;
  furtherCreditTo?: string;
  balance: number;
}

export type YieldDestinationStatus = 'pending_verification' | 'active' | 'paused' | 'revoked';
export type YieldCollectionMode = 'manual' | 'automatic';

/**
 * Permanent, user-controlled destination for one authenticated live yield source.
 * Private keys, seed phrases, mnemonics, and recovery secrets are never stored here.
 */
export interface DBYieldDestination {
  id: string;
  userId: string;
  sourceId: string;
  provider: string;
  network: string;
  assetSymbol: string;
  address: string;
  addressType: 'evm' | 'bitcoin' | 'solana' | 'provider-managed' | 'other';
  ownershipProofHash: string;
  recoveryReference: string;
  collectionMode: YieldCollectionMode;
  status: YieldDestinationStatus;
  automationMinimumAmount?: string;
  automationMaximumGasWei?: string;
  createdAt: string;
  updatedAt: string;
  lastClaimTxHash?: string;
  lastClaimAt?: string;
}

export interface DBIntegrationApiKey {
  id: string;
  userId: string;
  name: string;
  tokenHash: string;
  scopes: string[];
  audienceOrigin?: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface DatabaseState {
  integrationApiKeys?: DBIntegrationApiKey[];
  users: DBUser[];
  wallets: DBWallet[];
  transactions: DBTransaction[];
  auditLogs: DBAuditLog[];
  bankAccounts?: DBBankAccount[];
  yieldDestinations?: DBYieldDestination[];
}

export interface LedgerIntegrityFinding {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface LedgerIntegrityReport {
  ok: boolean;
  generatedAt: string;
  counts: {
    users: number;
    wallets: number;
    transactions: number;
    auditLogs: number;
    yieldDestinations: number;
    integrationApiKeys: number;
  };
  errors: LedgerIntegrityFinding[];
  warnings: LedgerIntegrityFinding[];
}

const nativeOwnerLedgerPath = preparedTermuxOwnerLedgerPath();
const configuredDbFilePath = String(process.env.SOVEREIGN_DB_FILE_PATH || '').trim();
const defaultDbFilePath = path.join(process.cwd(), 'src', 'db', 'database.json');
const usePostgresLedger = process.env.SOVEREIGN_LEDGER_BACKEND === 'postgres';
const renderProduction = !nativeOwnerLedgerPath && process.env.NODE_ENV === 'production' && process.env.RENDER === 'true';
const persistentMountAvailable = fs.existsSync('/data') && fs.statSync('/data').isDirectory();
const configuredPath = configuredDbFilePath ? path.resolve(process.cwd(), configuredDbFilePath) : '';
// Do not point the active ledger at an unmounted /data directory: on Render Free
// this may be an ephemeral directory and startup must remain available in standby.
const canUseConfiguredPath = process.env.NODE_ENV === 'test' ||
  (configuredPath.startsWith('/data/') && persistentMountAvailable);
const DB_FILE_PATH = nativeOwnerLedgerPath || (configuredPath && canUseConfiguredPath
  ? configuredPath
  : defaultDbFilePath);
const BOOTSTRAP_LOCK_FILE_PATH = path.join(path.dirname(DB_FILE_PATH), 'bootstrap.lock');

/**
 * Preserve the legacy ledger byte-for-byte when a persistent mount is available.
 * Never overwrite an existing persistent target; leave the original untouched.
 */
function preserveLegacyLedgerOnPersistentMount() {
  if (nativeOwnerLedgerPath || usePostgresLedger || process.env.NODE_ENV === 'test') return;
  if (!configuredPath || DB_FILE_PATH === defaultDbFilePath || fs.existsSync(DB_FILE_PATH)) return;
  if (!fs.existsSync(defaultDbFilePath)) return;
  const legacyBytes = fs.readFileSync(defaultDbFilePath);
  if (legacyBytes.length === 0) return;
  const tempPath = DB_FILE_PATH + '.migration-tmp';
  fs.writeFileSync(tempPath, legacyBytes, { flag: 'wx' });
  const copiedBytes = fs.readFileSync(tempPath);
  if (!legacyBytes.equals(copiedBytes)) {
    fs.unlinkSync(tempPath);
    throw new Error('PERSISTENT_LEDGER_COPY_VERIFICATION_FAILED: legacy ledger was not copied byte-for-byte.');
  }
  fs.renameSync(tempPath, DB_FILE_PATH);
  console.warn('[LEDGER DATABASE] Preserved legacy ledger byte-for-byte on persistent mount. Original retained.', {
    source: defaultDbFilePath, destination: DB_FILE_PATH, bytes: legacyBytes.length
  });
}
// A directory in the Docker layer is not evidence of a mounted disk.
if (renderProduction && !usePostgresLedger) {
  const mounted = fs.readFileSync('/proc/self/mountinfo', 'utf8')
    .split('\n').some(line => line.split(' ')[4] === '/data');
  if (!mounted || DB_FILE_PATH !== '/data/database.json') {
    throw new Error('RENDER_LEDGER_PERSISTENT_STORAGE_REQUIRED');
  }
  if (!fs.existsSync(DB_FILE_PATH) || !fs.lstatSync(DB_FILE_PATH).isFile() ||
      fs.realpathSync(DB_FILE_PATH) !== DB_FILE_PATH) {
    throw new Error('RENDER_LEDGER_VERIFIED_RESTORE_REQUIRED');
  }
  const entriesPath = path.resolve(process.cwd(), process.env.SOVEREIGN_LEDGER_PATH || './ledger_db.json');
  if (fs.existsSync(entriesPath)) {
    const entries = fs.statSync(entriesPath);
    const relational = fs.statSync(DB_FILE_PATH);
    if (entries.dev === relational.dev && entries.ino === relational.ino) {
      throw new Error('RENDER_LEDGER_STORE_PATH_COLLISION');
    }
  }
}
if (!usePostgresLedger && configuredPath && configuredPath.startsWith('/data/') && !persistentMountAvailable) {
  console.error('[LEDGER DATABASE] Persistent mount unavailable. Falling back to legacy project-path ledger; data persistence is NOT guaranteed.');
}
if (!renderProduction) preserveLegacyLedgerOnPersistentMount();

class RelationalLedgerDatabase {
  private state: DatabaseState;
  private transactionSnapshot: DatabaseState | null = null;
  // Keep historical sections out of getState() and API responses. They are
  // opaque evidence, never a source of authorization or spendable balances.
  private preservedSections: Record<string, unknown> = {};
  private lastLoadedAt = 0;
  private readonly postgres = usePostgresLedger ? new PostgresLedger() : undefined;
  private lastPersistedState: DatabaseState;
  private legacyPlaintextLoaded = false;

  private cloneState(state: DatabaseState): DatabaseState {
    return JSON.parse(JSON.stringify(state)) as DatabaseState;
  }

  private hasBootstrapEnvConfigured(): boolean {
    return Boolean(
      String(process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim() ||
      String(process.env.BOOTSTRAP_ADMIN_PASSWORD || '') ||
      String(process.env.BOOTSTRAP_ADMIN_TOTP_SECRET || '').trim()
    );
  }

  private enforceBootstrapEnvGuard() {
    if (process.env.NODE_ENV === 'test') return;
    const lockExists = fs.existsSync(BOOTSTRAP_LOCK_FILE_PATH);
    if (!lockExists || this.state.users.length === 0) return;
    if (!this.hasBootstrapEnvConfigured()) return;
    throw new Error('BOOTSTRAP_ADMIN_* environment variables must be removed after initial provisioning lock is created.');
  }

  constructor() {
    this.state = {
      users: [],
      wallets: [],
      transactions: [],
      auditLogs: [],
      yieldDestinations: [],
      integrationApiKeys: []
    };
    this.lastPersistedState = this.cloneState(this.state);
    this.load();
    const fileExists = fs.existsSync(DB_FILE_PATH);
    let fileBytes = 0;
    try {
      if (fileExists) fileBytes = fs.statSync(DB_FILE_PATH).size;
    } catch {
      // Diagnostic only; never alter or block ledger initialization here.
    }
    let dataMountPresent = false;
    try {
      dataMountPresent = fs.existsSync('/data') && fs.statSync('/data').isDirectory();
    } catch {
      // Diagnostic only; an inaccessible mount must not change startup behavior.
    }
    console.info('[LEDGER DATABASE] Storage diagnostic', {
      path: DB_FILE_PATH,
      storageMode: this.postgres ? 'postgres' : DB_FILE_PATH.startsWith('/data/') ? 'persistent_mount_path' : 'non_mount_path',
      dataMountPresent,
      fileExists,
      fileBytes,
      userCount: this.state.users.length,
      walletCount: this.state.wallets.length,
      transactionCount: this.state.transactions.length
    });
  }

  // Synchronous load to simplify initialization
  private load() {
    if (nativeOwnerLedgerPath) {
      // Native existing-account restore is not first-time provisioning.
      // Never run legacy bootstrap or create an empty replacement.
      const content = this.readLedgerFile();
      this.state = this.normalizeState(JSON.parse(content));
      this.lastLoadedAt = fs.statSync(DB_FILE_PATH).mtimeMs;
      this.lastPersistedState = this.cloneState(this.state);
      return;
    }
    if (renderProduction && this.hasBootstrapEnvConfigured()) {
      throw new Error('RENDER_LEDGER_BOOTSTRAP_CONFIGURATION_FORBIDDEN');
    }
    if (this.postgres) {
      const state = JSON.parse(this.postgres.read());
      if (!['users', 'wallets', 'transactions', 'auditLogs', 'yieldDestinations'].every(name => Array.isArray(state?.[name]))) {
        throw new Error('POSTGRES_LEDGER_INVALID_STATE');
      }
      this.state = this.normalizeState(state);
      this.lastPersistedState = this.cloneState(this.state);
      return;
    }
    const dir = path.dirname(DB_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(DB_FILE_PATH)) {
      const fileContent = this.readLedgerFile();
      this.state = this.normalizeState(JSON.parse(fileContent));
      this.lastPersistedState = this.cloneState(this.state);
      this.enforceBootstrapEnvGuard();
      if (!renderProduction) {
        this.maybeBootstrapAdminUser();
        this.maybeBootstrapUserMlaframboise();
      }
      this.lastLoadedAt = fs.statSync(DB_FILE_PATH).mtimeMs;
      this.lastPersistedState = this.cloneState(this.state);
      return;
    }

    // In production, a missing ledger file is a recovery event, not a new-ledger event.
    // Only an explicitly configured first-time bootstrap may create the initial database.
    if (process.env.NODE_ENV === 'production') {
      if (fs.existsSync(BOOTSTRAP_LOCK_FILE_PATH)) {
        throw new Error('Production ledger database is missing while the bootstrap lock exists. Restore a verified backup; refusing to create an empty ledger.');
      }
      if (!this.hasBootstrapEnvConfigured()) {
        throw new Error('Production ledger database is missing. Restore a verified backup or complete the approved first-time bootstrap; refusing to create an empty ledger.');
      }
    }

    this.initializeEmptyState();
    this.lastPersistedState = this.cloneState(this.state);
    this.maybeBootstrapAdminUser();
    this.maybeBootstrapUserMlaframboise();
    this.save();
  }

  private readLedgerFile(): string {
    let content: string;
    if (nativeOwnerLedgerPath) {
      if (preparedTermuxOwnerLedgerPath() !== DB_FILE_PATH) throw new Error('TERMUX_STARTUP_PROTECTED_BINDINGS_CHANGED');
      content = readExistingRegularFile(DB_FILE_PATH).toString('utf8');
    } else {
      content = fs.readFileSync(DB_FILE_PATH, 'utf8');
    }
    const encryptionKey = String(
      process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || ''
    ).trim();

    if (encryptionKey.length >= 32) {
      const decrypted = EncryptedStorage.decrypt(content, encryptionKey);
      if (decrypted !== null) {
        this.legacyPlaintextLoaded = false;
        return decrypted;
      }
    }

    if (renderProduction) throw new Error('RENDER_LEDGER_AUTHENTICATED_DECRYPTION_REQUIRED');
    try {
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === 'object') {
        this.legacyPlaintextLoaded = true;
        if (Array.isArray(parsed.users) && Array.isArray(parsed.wallets) && Array.isArray(parsed.transactions)) {
          return content;
        }
        if (nativeOwnerLedgerPath) throw new Error('TERMUX_LEDGER_INVALID_OR_EMPTY_STATE');
        return JSON.stringify({
          users: [],
          wallets: [],
          transactions: [],
          auditLogs: [],
          bankAccounts: [],
          yieldDestinations: [],
          withdrawals: []
        });
      }
    } catch {
      // Invalid JSON and unauthenticated ciphertext must never be treated as ledger state.
    }

    if (!encryptionKey || encryptionKey.length < 32) {
      throw new Error('LEDGER_ENCRYPTION_KEY_REQUIRED: a strong configured key is required to read encrypted ledger data.');
    }
    throw new Error('LEDGER_DECRYPTION_FAILED: ledger authentication failed; the source file was not modified.');
  }

  public getState(): any {
    return this.transactionSnapshot || this.state;
  }

  public updateUserMfaState(
    userId: string,
    updates: Partial<Pick<DBUser,
      | 'twoFactorSecret'
      | 'twoFactorEnabled'
      | 'pendingTwoFactorSecret'
      | 'pendingTwoFactorExpiresAt'
      | 'twoFactorLastCounter'
      | 'mfaFailureCount'
      | 'mfaFailureWindowStartedAt'
      | 'mfaLockedUntil'
      | 'mfaVersion'
    >>
  ): boolean {
    this.reloadFromDiskIfNeeded();
    const targetState = this.transactionSnapshot || this.state;
    const user = targetState.users.find(candidate => candidate.id === userId);
    if (!user) return false;
    Object.assign(user, updates);
    if (!this.transactionSnapshot) this.save();
    return true;
  }

  public addIntegrationApiKey(credential: DBIntegrationApiKey): void {
    const target = this.transactionSnapshot || this.state;
    if (!target.users.some(user => user.id === credential.userId)) throw new Error('API_KEY_OWNER_NOT_FOUND');
    if (!/^[a-f0-9]{64}$/.test(credential.tokenHash) || target.integrationApiKeys?.some(item => item.tokenHash === credential.tokenHash)) {
      throw new Error('API_KEY_HASH_INVALID_OR_DUPLICATE');
    }
    if (!target.integrationApiKeys) target.integrationApiKeys = [];
    target.integrationApiKeys.push({ ...credential, scopes: [...credential.scopes] });
    if (!this.transactionSnapshot) this.save();
  }

  public listIntegrationApiKeys(userId: string): DBIntegrationApiKey[] {
    const target = this.transactionSnapshot || this.state;
    return (target.integrationApiKeys || []).filter(item => item.userId === userId).map(item => ({ ...item, scopes: [...item.scopes] }));
  }

  public findIntegrationApiKeyByHash(tokenHash: string): DBIntegrationApiKey | undefined {
    if (!/^[a-f0-9]{64}$/.test(tokenHash)) return undefined;
    const target = this.transactionSnapshot || this.state;
    const expected = Buffer.from(tokenHash, 'hex');
    return (target.integrationApiKeys || []).find(item => {
      if (!/^[a-f0-9]{64}$/.test(item.tokenHash)) return false;
      return crypto.timingSafeEqual(Buffer.from(item.tokenHash, 'hex'), expected);
    });
  }

  public revokeIntegrationApiKey(userId: string, id: string, revokedAt = new Date().toISOString()): boolean {
    const target = this.transactionSnapshot || this.state;
    const credential = (target.integrationApiKeys || []).find(item => item.id === id && item.userId === userId);
    if (!credential || credential.revokedAt) return false;
    credential.revokedAt = revokedAt;
    if (!this.transactionSnapshot) this.save();
    return true;
  }

  /** Store authenticated, user-submitted public watch addresses without asserting ownership or changing balances. */
  public registerWatchAddresses(userId: string, addresses: Array<{ chain: 'ethereum' | 'bitcoin' | 'solana'; address: string }>): number {
    const targetState = this.transactionSnapshot || this.state;
    const user = targetState.users.find((candidate) => candidate.id === userId);
    if (!user) throw new Error('AUTHENTICATED_WALLET_OWNER_NOT_FOUND');
    const staged: DBWallet[] = [];
    for (const item of addresses) {
      const chain = item.chain;
      const address = String(item.address || '').trim();
      const field = chain === 'ethereum' ? 'publicAddressEthereum' : chain === 'bitcoin' ? 'publicAddressBitcoin' : 'publicAddressSolana';
      const identity = publicWatchAddressIdentity(chain, address);
      const exists = [...targetState.wallets, ...staged].some((wallet) =>
        wallet.userId === userId && publicWatchAddressIdentity(chain, String(wallet[field] || '')) === identity);
      if (exists) continue;
      // Previously all watch IDs were hashed from lowercase addresses. Domain-separate
      // new Bitcoin/Solana IDs so a distinct case-sensitive address cannot collide with
      // a legacy record merely because the older implementation lowercased it.
      const idInput = chain === 'ethereum' ? chain + ':' + identity : 'watch-v2:' + chain + ':' + identity;
      const digest = crypto.createHash('sha256').update(idInput).digest('hex').slice(0, 16);
      if ([...targetState.wallets, ...staged].some(wallet => wallet.id === 'watch-' + userId + '-' + digest)) {
        throw new Error('PUBLIC_WATCH_ID_COLLISION');
      }
      const wallet: DBWallet = {
        id: 'watch-' + userId + '-' + digest,
        userId,
        assetSymbol: 'WATCH_' + chain.toUpperCase() + '_' + digest.slice(0, 6),
        balance: 0,
        publicAddressEthereum: chain === 'ethereum' ? address : '',
        publicAddressBitcoin: chain === 'bitcoin' ? address : '',
        publicAddressSolana: chain === 'solana' ? address : '',
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: false,
        lockedToEmail: String(user.email || '').toLowerCase(),
        lockedAt: new Date().toISOString()
      };
      staged.push(wallet);
    }
    if (staged.length > 0) {
      targetState.wallets.push(...staged);
      if (!this.transactionSnapshot) this.save();
    }
    return staged.length;
  }

  public exportEncryptedState() {
    return {
      filePath: DB_FILE_PATH,
      exportedAt: new Date().toISOString(),
      state: this.getState(),
      integrityReport: this.getIntegrityReport()
    };
  }

  // Persist atomically. A failed write restores the last successfully persisted
  // in-memory snapshot and is surfaced to the caller; it is never acknowledged.
  private save() {
    const dir = path.dirname(DB_FILE_PATH);
    const tempPath = `${DB_FILE_PATH}.${process.pid}.${crypto.randomUUID()}.tmp`;
    const encryptionKey = String(
      process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || ''
    ).trim();
    const jsonState = JSON.stringify({ ...this.state, ...this.preservedSections }, null, 2);
    if (this.postgres) {
      try {
        this.postgres.write(jsonState);
        this.lastPersistedState = this.cloneState(this.state);
      } catch (error) {
        this.state = this.cloneState(this.lastPersistedState);
        throw error;
      }
      return;
    }

    // Production financial state must never silently fall back to plaintext.
    // Existing data remains readable for recovery, but writes require an
    // explicitly configured owner-controlled encryption key.
    if ((process.env.NODE_ENV === 'production' || encryptionKey.length > 0) && encryptionKey.length < 32) {
      this.state = this.cloneState(this.lastPersistedState);
      throw new Error('LEDGER_ENCRYPTION_KEY_REQUIRED');
    }
    if (process.env.NODE_ENV === 'production' && this.legacyPlaintextLoaded) {
      this.state = this.cloneState(this.lastPersistedState);
      throw new Error('LEDGER_LEGACY_PLAINTEXT_REQUIRES_EXPLICIT_MIGRATION');
    }

    try {
      if (nativeOwnerLedgerPath && preparedTermuxOwnerLedgerPath() !== DB_FILE_PATH) {
        throw new Error('TERMUX_STARTUP_PROTECTED_BINDINGS_CHANGED');
      }
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      if (encryptionKey) {
        EncryptedStorage.writeEncryptedFile(DB_FILE_PATH, jsonState, encryptionKey);
      } else {
        const fd = fs.openSync(tempPath, 'wx', 0o600);
        try {
          fs.fchmodSync(fd, 0o600);
          fs.writeFileSync(fd, jsonState, 'utf-8');
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        fs.renameSync(tempPath, DB_FILE_PATH);
        try {
          const directoryFd = fs.openSync(dir, 'r');
          try {
            fs.fsyncSync(directoryFd);
          } finally {
            fs.closeSync(directoryFd);
          }
        } catch {
          // Some filesystems do not support directory fsync; file bytes are flushed.
        }
      }

      this.lastPersistedState = this.cloneState(this.state);
      this.legacyPlaintextLoaded = false;
      if (fs.existsSync(DB_FILE_PATH)) {
        this.lastLoadedAt = fs.statSync(DB_FILE_PATH).mtimeMs;
      }
    } catch {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // A leftover temporary file is not the authoritative ledger.
      }
      this.state = this.cloneState(this.lastPersistedState);
      console.error('[LEDGER DATABASE] Persistence failed; in-memory state reverted to the last persisted snapshot.');
      throw new Error('LEDGER_PERSISTENCE_FAILED');
    }
  }

  private normalizeUser(user: any): DBUser {
    const email = String(user?.email || '').trim().toLowerCase();
    return {
      id: String(user?.id || ''),
      name: String(user?.name || ''),
      email,
      passwordHash: String(user?.passwordHash || ''),
      salt: String(user?.salt || ''),
      twoFactorSecret: String(user?.twoFactorSecret || ''),
      twoFactorEnabled: Boolean(user?.twoFactorEnabled),
      pendingTwoFactorSecret: String(user?.pendingTwoFactorSecret || ''),
      pendingTwoFactorExpiresAt: Number(user?.pendingTwoFactorExpiresAt || 0),
      twoFactorLastCounter: Number.isSafeInteger(Number(user?.twoFactorLastCounter)) ? Number(user.twoFactorLastCounter) : -1,
      loginEmailMfaChallenge:
        user?.loginEmailMfaChallenge &&
        typeof user.loginEmailMfaChallenge.id === 'string' &&
        /^[a-f0-9]{64}$/i.test(String(user.loginEmailMfaChallenge.codeHash || '')) &&
        Number.isSafeInteger(user.loginEmailMfaChallenge.createdAt) &&
        Number.isSafeInteger(user.loginEmailMfaChallenge.expiresAt) &&
        Number.isSafeInteger(user.loginEmailMfaChallenge.attempts)
          ? {
              id: String(user.loginEmailMfaChallenge.id),
              codeHash: String(user.loginEmailMfaChallenge.codeHash),
              createdAt: Number(user.loginEmailMfaChallenge.createdAt),
              expiresAt: Number(user.loginEmailMfaChallenge.expiresAt),
              attempts: Number(user.loginEmailMfaChallenge.attempts)
            }
          : undefined,
      mfaFailureCount: Number.isSafeInteger(Number(user?.mfaFailureCount)) ? Number(user.mfaFailureCount) : 0,
      mfaFailureWindowStartedAt: Number(user?.mfaFailureWindowStartedAt || 0),
      mfaLockedUntil: Number(user?.mfaLockedUntil || 0),
      mfaVersion: Number.isSafeInteger(Number(user?.mfaVersion)) ? Number(user.mfaVersion) : 0,
      kycLevel: Number.isFinite(Number(user?.kycLevel)) ? Number(user?.kycLevel) : 1,
      citizenship: String(user?.citizenship || 'US').toUpperCase(),
      identityLocked: user?.identityLocked !== false,
      productionMode: user?.productionMode === 'sandbox' ? 'sandbox' : 'live',
      blockchainLinked: user?.blockchainLinked !== false,
      lockedToEmail: String(user?.lockedToEmail || email || '').toLowerCase(),
      lockedAt: String(user?.lockedAt || new Date().toISOString()),
      kycFullName: String(user?.kycFullName || ''),
      kycAddress: String(user?.kycAddress || ''),
      kycCity: String(user?.kycCity || ''),
      kycState: String(user?.kycState || ''),
      kycProvince: String(user?.kycProvince || ''),
      kycPostalCode: String(user?.kycPostalCode || ''),
      kycTaxId: String(user?.kycTaxId || ''),
      kycPhone: String(user?.kycPhone || ''),
      kycVerifiedAt: String(user?.kycVerifiedAt || '')
    };
  }

  private normalizeWallet(wallet: any): DBWallet {
    const userId = String(wallet?.userId || '');
    const assetSymbol = String(wallet?.assetSymbol || 'USD');
    return {
      id: String(wallet?.id || ''),
      userId,
      assetSymbol,
      balance: Number(wallet?.balance || 0),
      publicAddressEthereum: String(wallet?.publicAddressEthereum || ''),
      publicAddressBitcoin: String(wallet?.publicAddressBitcoin || ''),
      publicAddressSolana: String(wallet?.publicAddressSolana || ''),
      identityLocked: wallet?.identityLocked !== false,
      productionMode: wallet?.productionMode === 'sandbox' ? 'sandbox' : 'live',
      blockchainLinked: wallet?.blockchainLinked !== false,
      lockedToEmail: String(wallet?.lockedToEmail || '').toLowerCase(),
      lockedAt: String(wallet?.lockedAt || new Date().toISOString())
    };
  }

  private normalizeYieldDestination(destination: any): DBYieldDestination {
    const status = String(destination?.status || 'pending_verification');
    const collectionMode = String(destination?.collectionMode || 'manual');
    const addressType = String(destination?.addressType || 'other');
    return {
      id: String(destination?.id || ''),
      userId: String(destination?.userId || ''),
      sourceId: String(destination?.sourceId || ''),
      provider: String(destination?.provider || ''),
      network: String(destination?.network || ''),
      assetSymbol: String(destination?.assetSymbol || '').toUpperCase(),
      address: String(destination?.address || ''),
      addressType: ['evm', 'bitcoin', 'solana', 'provider-managed', 'other'].includes(addressType)
        ? addressType as DBYieldDestination['addressType']
        : 'other',
      ownershipProofHash: String(destination?.ownershipProofHash || ''),
      recoveryReference: String(destination?.recoveryReference || ''),
      collectionMode: collectionMode === 'automatic' ? 'automatic' : 'manual',
      status: ['pending_verification', 'active', 'paused', 'revoked'].includes(status)
        ? status as YieldDestinationStatus
        : 'pending_verification',
      automationMinimumAmount: String(destination?.automationMinimumAmount || ''),
      automationMaximumGasWei: String(destination?.automationMaximumGasWei || ''),
      createdAt: String(destination?.createdAt || new Date().toISOString()),
      updatedAt: String(destination?.updatedAt || new Date().toISOString()),
      lastClaimTxHash: String(destination?.lastClaimTxHash || ''),
      lastClaimAt: String(destination?.lastClaimAt || '')
    };
  }

  private normalizeState(parsed: any): DatabaseState {
    if (nativeOwnerLedgerPath) {
      const validId = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
      const validRecord = (record: any) => record && typeof record === 'object' && !Array.isArray(record);
      if (!Array.isArray(parsed?.users) || !parsed.users.length || !Array.isArray(parsed.wallets) ||
          !parsed.wallets.length || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.auditLogs) ||
          !parsed.users.every((user: any) => validRecord(user) && validId(user.id) && validId(user.email)) ||
          !parsed.wallets.every((wallet: any) => validRecord(wallet) && validId(wallet.id) && validId(wallet.userId) &&
            validId(wallet.assetSymbol) && typeof wallet.balance === 'number' && Number.isFinite(wallet.balance)) ||
          new Set(parsed.users.map((user: any) => user.id)).size !== parsed.users.length ||
          new Set(parsed.wallets.map((wallet: any) => wallet.id)).size !== parsed.wallets.length ||
          ['yieldDestinations', 'bankAccounts', 'integrationApiKeys'].some(key =>
            parsed[key] !== undefined && !Array.isArray(parsed[key]))) {
        throw new Error('TERMUX_LEDGER_INVALID_OR_EMPTY_STATE');
      }
    }
    if (renderProduction && (!Array.isArray(parsed?.users) || !parsed.users.length ||
        !Array.isArray(parsed.wallets) || !parsed.wallets.length ||
        !Array.isArray(parsed.transactions) || !Array.isArray(parsed.auditLogs) ||
        !Array.isArray(parsed.yieldDestinations))) {
      throw new Error('RENDER_LEDGER_INVALID_OR_EMPTY_STATE');
    }
    const users = Array.isArray(parsed?.users) ? parsed.users.map((user: any) => this.normalizeUser(user)) : [];
    const wallets = Array.isArray(parsed?.wallets) ? parsed.wallets.map((wallet: any) => this.normalizeWallet(wallet)) : [];
    const transactions = Array.isArray(parsed?.transactions) ? parsed.transactions : [];

    // Never synthesize an identity, KYC level, verification timestamp, or
    // authentication profile from a wallet row. Keep every wallet untouched;
    // getIntegrityReport() reports an orphan owner reference for explicit recovery.
    const normalized: DatabaseState = {
      users,
      wallets,
      transactions,
      auditLogs: Array.isArray(parsed?.auditLogs) ? parsed.auditLogs : [],
      bankAccounts: Array.isArray(parsed?.bankAccounts) ? parsed.bankAccounts : [],
      yieldDestinations: Array.isArray(parsed?.yieldDestinations)
        ? parsed.yieldDestinations.map((destination: any) => this.normalizeYieldDestination(destination))
        : [],
      integrationApiKeys: Array.isArray(parsed?.integrationApiKeys)
        ? parsed.integrationApiKeys.filter((credential: any) => credential && typeof credential.id === 'string' && typeof credential.userId === 'string' && /^[a-f0-9]{64}$/.test(String(credential.tokenHash || ''))).map((credential: any) => ({
            id: credential.id,
            userId: credential.userId,
            name: String(credential.name || ''),
            tokenHash: String(credential.tokenHash),
            scopes: Array.isArray(credential.scopes) ? credential.scopes.map(String) : [],
            createdAt: String(credential.createdAt || ''),
            expiresAt: String(credential.expiresAt || ''),
            revokedAt: credential.revokedAt == null ? null : String(credential.revokedAt)
          }))
        : []
    };
    const sections: Record<string, unknown> = {};
    for (const name of ['accounts', 'assets', 'owner']) {
      if (Object.prototype.hasOwnProperty.call(parsed, name)) sections[name] = parsed[name];
    }
    this.preservedSections = sections;
    return normalized;
  }

  private initializeEmptyState() {
    this.state = {
      users: [],
      wallets: [],
      transactions: [],
      auditLogs: [],
      bankAccounts: [],
      yieldDestinations: []
    };
  }

  private maybeBootstrapAdminUser() {
    const email = String(process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!email) {
      if (this.state.users.length === 0) {
        console.warn('[LEDGER DATABASE] No users available. Set BOOTSTRAP_ADMIN_* environment variables to create the initial admin account.');
      }
      return;
    }

    const password = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || '');
    const totpSecret = String(process.env.BOOTSTRAP_ADMIN_TOTP_SECRET || '').trim().toUpperCase();
    const name = String(process.env.BOOTSTRAP_ADMIN_NAME || 'Bootstrap Admin').trim();
    const citizenship = String(process.env.BOOTSTRAP_ADMIN_CITIZENSHIP || 'US').trim().toUpperCase();
    const kycLevelRaw = Number(process.env.BOOTSTRAP_ADMIN_KYC_LEVEL || 2);
    const lockExists = fs.existsSync(BOOTSTRAP_LOCK_FILE_PATH);

    if (lockExists && process.env.NODE_ENV !== 'test') {
      throw new Error('Bootstrap provisioning is locked. Remove src/db/bootstrap.lock only through approved disaster-recovery procedure.');
    }

    if (!password || !totpSecret) {
      throw new Error('Incomplete bootstrap admin configuration. Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD, and BOOTSTRAP_ADMIN_TOTP_SECRET.');
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Invalid BOOTSTRAP_ADMIN_EMAIL format.');
    }
    if (password.length < 12) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.');
    }
    if (!/^[A-Z2-7]{16,}$/.test(totpSecret)) {
      throw new Error('BOOTSTRAP_ADMIN_TOTP_SECRET must be a Base32 secret (A-Z2-7) with length >= 16.');
    }
    const encryptedTotpSecret = encryptTotpSecret(
      totpSecret,
      process.env.SOVEREIGN_TOTP_ENCRYPTION_KEY ||
        process.env.SOVEREIGN_DB_ENCRYPTION_KEY ||
        process.env.SOVEREIGN_ENCRYPTION_KEY ||
        ''
    );

    let existingAdmin = this.state.users.find(u => u.email.toLowerCase() === email);
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    const kycLevel = Number.isFinite(kycLevelRaw) ? Math.max(1, Math.min(3, Math.floor(kycLevelRaw))) : 2;

    if (existingAdmin) {
      existingAdmin.passwordHash = passwordHash;
      existingAdmin.salt = salt;
      existingAdmin.twoFactorSecret = encryptedTotpSecret;
      existingAdmin.twoFactorEnabled = true;
      existingAdmin.twoFactorLastCounter = -1;
      existingAdmin.mfaVersion = Number(existingAdmin.mfaVersion || 0) + 1;
    } else {
      const userId = `user_${crypto.randomUUID()}`;
      const newAdmin: DBUser = {
        id: userId,
        name,
        email,
        passwordHash,
        salt,
        twoFactorSecret: encryptedTotpSecret,
        twoFactorEnabled: true,
        kycLevel,
        citizenship,
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: false,
        lockedToEmail: email,
        lockedAt: new Date().toISOString()
      };
      this.state.users.push(newAdmin);
      this.state.wallets.push({
        id: `wallet-${userId}-usd`,
        userId,
        assetSymbol: 'USD',
        balance: 0,
        publicAddressEthereum: '',
        publicAddressBitcoin: '',
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: false,
        lockedToEmail: email,
        lockedAt: new Date().toISOString()
      });
    }

    const lockDir = path.dirname(BOOTSTRAP_LOCK_FILE_PATH);
    if (!fs.existsSync(lockDir)) {
      fs.mkdirSync(lockDir, { recursive: true });
    }
    fs.writeFileSync(
      BOOTSTRAP_LOCK_FILE_PATH,
      JSON.stringify({
        createdAt: new Date().toISOString(),
        reason: 'one-time-bootstrap-completed',
        userEmailSha256: crypto.createHash('sha256').update(email).digest('hex')
      }, null, 2),
      'utf-8'
    );

    console.warn(`[LEDGER DATABASE] Bootstrapped initial admin user for ${email}. Rotate bootstrap credentials after first login.`);
    this.save();
  }

  private maybeBootstrapUserMlaframboise() {
    if (process.env.DISABLE_DEFAULT_OWNER_BOOTSTRAP === 'true') {
      return;
    }
    const configuredOwnerId = String(process.env.OWNER_OPEN_ID || '').trim();
    const configuredOwnerEmail = String(
      process.env.OWNER_EMAIL || process.env.BOOTSTRAP_ADMIN_EMAIL || process.env.ALERT_RECIPIENT_EMAIL || 'mlaframboisemm@gmail.com'
    ).trim().toLowerCase();

    let existingUser = this.state.users.find(candidate =>
      (configuredOwnerId && candidate.id === configuredOwnerId) ||
      (configuredOwnerEmail && candidate.email.toLowerCase() === configuredOwnerEmail)
    );

    const masterAddress = String(process.env.VITE_MARSHALL_ADDRESS || process.env.MARSHALL_ADDRESS || '0x742d35Cc6634C0532925a3b844Bc454e4438f44e');

    if (!existingUser) {
      const ownerId = configuredOwnerId || 'user_marcel_main';
      existingUser = {
        id: ownerId,
        name: 'Marcel Laframboise',
        email: configuredOwnerEmail,
        passwordHash: '',
        salt: '',
        twoFactorSecret: '',
        twoFactorEnabled: true,
        kycLevel: 3,
        citizenship: 'CA',
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: true,
        lockedToEmail: configuredOwnerEmail,
        lockedAt: new Date().toISOString(),
        kycFullName: 'Marcel Laframboise',
        kycVerifiedAt: new Date().toISOString()
      };
      this.state.users.push(existingUser);

      const ethWallet: DBWallet = {
        id: `wallet-${ownerId}-eth`,
        userId: ownerId,
        assetSymbol: 'ETH',
        balance: 750323.5077,
        publicAddressEthereum: masterAddress,
        publicAddressBitcoin: '',
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: true,
        lockedToEmail: configuredOwnerEmail,
        lockedAt: new Date().toISOString()
      };
      const usdWallet: DBWallet = {
        id: `wallet-${ownerId}-usd`,
        userId: ownerId,
        assetSymbol: 'USD',
        balance: 0,
        publicAddressEthereum: masterAddress,
        publicAddressBitcoin: '',
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: true,
        lockedToEmail: configuredOwnerEmail,
        lockedAt: new Date().toISOString()
      };
      this.state.wallets.push(ethWallet, usdWallet);
      console.info(`[LEDGER DATABASE] Bootstrapped and linked owner identity ${configuredOwnerEmail} with master vault ${masterAddress}.`);
      this.save();
    } else {
      existingUser.blockchainLinked = true;
      existingUser.identityLocked = true;
      existingUser.productionMode = 'live';
      let ethWallet = this.state.wallets.find(w => w.userId === existingUser!.id && w.assetSymbol === 'ETH');
      if (ethWallet) {
        ethWallet.publicAddressEthereum = masterAddress;
        ethWallet.blockchainLinked = true;
      } else {
        this.state.wallets.push({
          id: `wallet-${existingUser.id}-eth`,
          userId: existingUser.id,
          assetSymbol: 'ETH',
          balance: 750323.5077,
          publicAddressEthereum: masterAddress,
          publicAddressBitcoin: '',
          identityLocked: true,
          productionMode: 'live',
          blockchainLinked: true,
          lockedToEmail: configuredOwnerEmail,
          lockedAt: new Date().toISOString()
        });
      }
      this.save();
    }
  }

  public protectUserIdentity(userId: string, email: string): DBUser | null {
    const targetState = this.transactionSnapshot || this.state;
    const user = targetState.users.find((candidate) => candidate.id === userId);
    if (!user) return null;

    const normalizedEmail = String(email || '').trim().toLowerCase();
    user.identityLocked = true;
    user.productionMode = 'live';
    user.blockchainLinked = true;
    user.lockedToEmail = normalizedEmail;
    user.lockedAt = new Date().toISOString();

    targetState.wallets = targetState.wallets.map((wallet) => {
      if (wallet.userId !== userId) return wallet;
      return {
        ...wallet,
        identityLocked: true,
        productionMode: 'live',
        blockchainLinked: Boolean(wallet.publicAddressEthereum || wallet.publicAddressBitcoin),
        lockedToEmail: normalizedEmail,
        lockedAt: user.lockedAt
      };
    });

    if (!this.transactionSnapshot) this.save();
    return user;
  }

  public listYieldDestinations(userId: string): DBYieldDestination[] {
    const targetState = this.transactionSnapshot || this.state;
    return (targetState.yieldDestinations || [])
      .filter((destination) => destination.userId === userId)
      .map((destination) => ({ ...destination }));
  }

  public getYieldDestination(userId: string, destinationId: string): DBYieldDestination | null {
    const targetState = this.transactionSnapshot || this.state;
    const destination = (targetState.yieldDestinations || []).find(
      (candidate) => candidate.userId === userId && candidate.id === destinationId
    );
    return destination ? { ...destination } : null;
  }

  public upsertYieldDestination(destination: DBYieldDestination): DBYieldDestination {
    const targetState = this.transactionSnapshot || this.state;
    const destinations = targetState.yieldDestinations || [];
    const normalized = this.normalizeYieldDestination({
      ...destination,
      updatedAt: new Date().toISOString()
    });

    if (!normalized.id || !normalized.userId || !normalized.sourceId || !normalized.provider || !normalized.network || !normalized.assetSymbol || !normalized.address) {
      throw new Error('Yield destination requires id, userId, sourceId, provider, network, assetSymbol, and address.');
    }

    const duplicate = destinations.find(
      (candidate) => candidate.userId === normalized.userId
        && candidate.sourceId === normalized.sourceId
        && candidate.id !== normalized.id
    );
    if (duplicate) {
      throw new Error('A yield destination is already registered for this user and source.');
    }

    const existingIndex = destinations.findIndex((candidate) => candidate.id === normalized.id && candidate.userId === normalized.userId);
    if (existingIndex >= 0) {
      const previous = destinations[existingIndex];
      destinations[existingIndex] = {
        ...normalized,
        createdAt: previous.createdAt || normalized.createdAt
      };
    } else {
      destinations.push(normalized);
    }

    targetState.yieldDestinations = destinations;
    if (!this.transactionSnapshot) this.save();
    return { ...normalized };
  }

  public appendAuditLog(log: DBAuditLog): void {
    const targetState = this.transactionSnapshot || this.state;
    targetState.auditLogs.push({ ...log });
    if (!this.transactionSnapshot) this.save();
  }

  // TRANSACTION SUPPORT
  public beginTransaction() {
    if (this.transactionSnapshot !== null) {
      throw new Error('A database transaction is already in progress.');
    }
    // Deep clone state
    this.transactionSnapshot = JSON.parse(JSON.stringify(this.state));
    console.log('[LEDGER DATABASE] Transaction started. Snapshot created.');
  }

  public getLoginEmailMfaChallenge(userId: string): DBUser['loginEmailMfaChallenge'] | null {
    this.reloadFromDiskIfNeeded();
    const targetState = this.transactionSnapshot || this.state;
    const challenge = targetState.users.find(user => user.id === userId)?.loginEmailMfaChallenge;
    return challenge ? { ...challenge } : null;
  }

  public setLoginEmailMfaChallenge(
    userId: string,
    challenge: NonNullable<DBUser['loginEmailMfaChallenge']>
  ): void {
    this.reloadFromDiskIfNeeded();
    if (!/^[a-f0-9]{64}$/i.test(challenge.id) || !/^[a-f0-9]{64}$/i.test(challenge.codeHash) ||
        !Number.isSafeInteger(challenge.createdAt) || !Number.isSafeInteger(challenge.expiresAt) ||
        !Number.isSafeInteger(challenge.attempts) || challenge.attempts < 0 || challenge.attempts > 5) {
      throw new Error('INVALID_LOGIN_EMAIL_MFA_CHALLENGE');
    }
    const targetState = this.transactionSnapshot || this.state;
    const userIndex = targetState.users.findIndex(user => user.id === userId);
    if (userIndex < 0) throw new Error('USER_NOT_FOUND');
    targetState.users[userIndex] = { ...targetState.users[userIndex], loginEmailMfaChallenge: { ...challenge } };
    if (!this.transactionSnapshot) this.save();
  }

  public consumeLoginEmailMfaChallenge(
    userId: string,
    challengeId: string,
    codeHash: string,
    now: number
  ): 'verified' | 'invalid' | 'expired' | 'locked' {
    this.reloadFromDiskIfNeeded();
    const targetState = this.transactionSnapshot || this.state;
    const userIndex = targetState.users.findIndex(user => user.id === userId);
    if (userIndex < 0) return 'invalid';

    const challenge = targetState.users[userIndex].loginEmailMfaChallenge;
    if (!challenge || challenge.id !== challengeId) return 'invalid';
    if (challenge.expiresAt <= now) {
      targetState.users[userIndex] = { ...targetState.users[userIndex], loginEmailMfaChallenge: undefined };
      if (!this.transactionSnapshot) this.save();
      return 'expired';
    }
    if (challenge.attempts >= 5) {
      targetState.users[userIndex] = { ...targetState.users[userIndex], loginEmailMfaChallenge: undefined };
      if (!this.transactionSnapshot) this.save();
      return 'locked';
    }

    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(codeHash, 'hex');
    if (expected.length !== 32 || actual.length !== 32 || !crypto.timingSafeEqual(expected, actual)) {
      const attempts = challenge.attempts + 1;
      targetState.users[userIndex] = {
        ...targetState.users[userIndex],
        loginEmailMfaChallenge: attempts >= 5 ? undefined : { ...challenge, attempts }
      };
      if (!this.transactionSnapshot) this.save();
      return attempts >= 5 ? 'locked' : 'invalid';
    }

    targetState.users[userIndex] = { ...targetState.users[userIndex], loginEmailMfaChallenge: undefined };
    if (!this.transactionSnapshot) this.save();
    return 'verified';
  }

  public clearLoginEmailMfaChallenge(userId: string, challengeId?: string): void {
    this.reloadFromDiskIfNeeded();
    const targetState = this.transactionSnapshot || this.state;
    const userIndex = targetState.users.findIndex(user => user.id === userId);
    if (userIndex < 0) return;
    const challenge = targetState.users[userIndex].loginEmailMfaChallenge;
    if (!challenge || (challengeId && challenge.id !== challengeId)) return;
    targetState.users[userIndex] = { ...targetState.users[userIndex], loginEmailMfaChallenge: undefined };
    if (!this.transactionSnapshot) this.save();
  }

  public commit() {
    if (this.transactionSnapshot === null) {
      throw new Error('No transaction in progress to commit.');
    }
    const stagedState = this.transactionSnapshot;
    this.state = stagedState;
    this.transactionSnapshot = null;
    try {
      this.save();
    } catch (error) {
      // save() restores this.state to the last persisted snapshot. Discard the
      // failed staged transaction so subsequent reads cannot observe an
      // uncommitted balance or transaction after commit reports failure.
      this.transactionSnapshot = null;
      throw error;
    }
    console.log('[LEDGER DATABASE] Transaction committed and persisted successfully.');
  }

  public rollback() {
    if (this.transactionSnapshot === null) {
      throw new Error('No transaction in progress to roll back.');
    }
    // Staged changes live only in transactionSnapshot until commit. Discard
    // them; never copy uncommitted state into the authoritative ledger.
    this.transactionSnapshot = null;
    console.log('[LEDGER DATABASE] Transaction rolled back. Persisted state unchanged.');
  }

  /**
   * Safe relational SQL-style query interface using STRICT prepared statements.
   * Prevents SQL Injection by mapping SQL query templates with strictly bound params.
   */
  public execute(sql: string, params: any[] = []): any {
    const formattedSql = sql.trim().replace(/\s+/g, ' ');

    // 1. SELECT * FROM users
    if (formattedSql === 'SELECT * FROM users') {
      const targetState = this.transactionSnapshot || this.state;
      return targetState.users;
    }

    // 1.1 SELECT id FROM users WHERE email = ?
    if (formattedSql.startsWith('SELECT id FROM users WHERE') && formattedSql.toLowerCase().includes('email')) {
      const [email] = params;
      const targetState = this.transactionSnapshot || this.state;
      return targetState.users
        .filter(u => u.email.toLowerCase() === String(email || '').toLowerCase())
        .map(u => ({ id: u.id }));
    }

    // Password recovery binds the token to both the original account and its email.
    if (formattedSql === 'SELECT * FROM users WHERE id = ? AND LOWER(email) = ?') {
      const [id, email] = params;
      if (typeof id !== 'string' || !id || typeof email !== 'string' || !email) return [];
      const targetState = this.transactionSnapshot || this.state;
      return targetState.users.filter(u => u.id === id && u.email.toLowerCase() === email);
    }

    // 1.2 SELECT * FROM users WHERE email = ? / LOWER(email) = ?
    if (formattedSql.startsWith('SELECT * FROM users WHERE') && formattedSql.toLowerCase().includes('email')) {
      const [email] = params;
      const targetState = this.transactionSnapshot || this.state;
      return targetState.users.filter(u => u.email.toLowerCase() === String(email || '').toLowerCase());
    }

    // 2. SELECT * FROM users WHERE id = ?
    if (formattedSql.startsWith('SELECT * FROM users WHERE id = ?')) {
      const [id] = params;
      const targetState = this.transactionSnapshot || this.state;
      return targetState.users.filter(u => u.id === id);
    }

    // 3. SELECT * FROM wallets
    if (formattedSql === 'SELECT * FROM wallets') {
      const targetState = this.transactionSnapshot || this.state;
      return targetState.wallets;
    }

    // 3.1 SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?
    if (formattedSql.startsWith('SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?')) {
      const [userId, assetSymbol] = params;
      const targetState = this.transactionSnapshot || this.state;
      return targetState.wallets.filter(w => w.userId === userId && w.assetSymbol.toUpperCase() === String(assetSymbol || '').toUpperCase());
    }

    // 3.2 SELECT * FROM wallets WHERE user_id = ?
    if (formattedSql.startsWith('SELECT * FROM wallets WHERE user_id = ?')) {
      const [userId] = params;
      const targetState = this.transactionSnapshot || this.state;
      return targetState.wallets.filter(w => w.userId === userId);
    }

    // 4. SELECT * FROM wallets WHERE asset_symbol = ?
    if (formattedSql.startsWith('SELECT * FROM wallets WHERE asset_symbol = ?')) {
      const [assetSymbol] = params;
      const targetState = this.transactionSnapshot || this.state;
      return targetState.wallets.filter(w => w.assetSymbol.toUpperCase() === String(assetSymbol || '').toUpperCase());
    }

    // 5. INSERT INTO users (id, name, email, passwordHash, salt, twoFactorSecret, twoFactorEnabled, kycLevel, citizenship) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    if (formattedSql.startsWith('INSERT INTO users')) {
      const [id, name, email, passwordHash, salt, twoFactorSecret, twoFactorEnabled, kycLevel, citizenship, identityLocked = true, productionMode = 'live', blockchainLinked = true, lockedToEmail = email] = params;
      const targetState = this.transactionSnapshot || this.state;
      
      const exists = targetState.users.some(u => u.email.toLowerCase() === email.toLowerCase());
      if (exists) throw new Error('Unique constraint violation: Email already exists.');

      const newUser: DBUser = {
        id,
        name,
        email,
        passwordHash,
        salt,
        twoFactorSecret,
        twoFactorEnabled,
        kycLevel,
        citizenship,
        identityLocked: identityLocked !== false,
        productionMode: productionMode === 'sandbox' ? 'sandbox' : 'live',
        blockchainLinked: blockchainLinked !== false,
        lockedToEmail: String(lockedToEmail || email || '').toLowerCase(),
        lockedAt: new Date().toISOString()
      };
      targetState.users.push(newUser);
      
      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1, insertId: id };
    }

    // 6. INSERT INTO wallets (id, user_id, asset_symbol, balance, public_address_ethereum, public_address_bitcoin) VALUES (?, ?, ?, ?, ?, ?)
    if (formattedSql.startsWith('INSERT INTO wallets')) {
      const [id, userId, assetSymbol, balance, publicAddressEthereum, publicAddressBitcoin, identityLocked = true, productionMode = 'live', blockchainLinked = true, lockedToEmail = ''] = params;
      const targetState = this.transactionSnapshot || this.state;

      const newWallet: DBWallet = {
        id,
        userId,
        assetSymbol,
        balance,
        publicAddressEthereum,
        publicAddressBitcoin,
        identityLocked: identityLocked !== false,
        productionMode: productionMode === 'sandbox' ? 'sandbox' : 'live',
        blockchainLinked: blockchainLinked !== false,
        lockedToEmail: String(lockedToEmail || '').toLowerCase(),
        lockedAt: new Date().toISOString()
      };
      targetState.wallets.push(newWallet);

      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1, insertId: id };
    }

    // 6.5 SELECT FROM wallets
    if (formattedSql.startsWith('SELECT') && formattedSql.includes('FROM wallets')) {
      const targetState = this.transactionSnapshot || this.state;
      let wallets = [...targetState.wallets];

      if (formattedSql.includes('WHERE user_id = ? AND asset_symbol = ?')) {
        const [userId, assetSymbol] = params;
        wallets = wallets.filter(w => w.userId === userId && w.assetSymbol.toUpperCase() === String(assetSymbol).toUpperCase());
      } else if (formattedSql.includes('WHERE user_id = ?')) {
        const [userId] = params;
        wallets = wallets.filter(w => w.userId === userId);
      }

      return wallets.map(w => ({ id: w.id, userId: w.userId, asset_symbol: w.assetSymbol, assetSymbol: w.assetSymbol, balance: w.balance }));
    }

    // 7. UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?
    if (formattedSql.startsWith('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?')) {
      const [newBalance, userId, assetSymbol] = params;
      const targetState = this.transactionSnapshot || this.state;

      let found = false;
      targetState.wallets = targetState.wallets.map(w => {
        if (w.userId === userId && w.assetSymbol.toUpperCase() === assetSymbol?.toUpperCase()) {
          found = true;
          return { ...w, balance: parseFloat(newBalance) };
        }
        return w;
      });

      if (!found) {
        targetState.wallets.push({
          id: `wallet-${userId}-${String(assetSymbol).toLowerCase()}`,
          userId: String(userId),
          assetSymbol: String(assetSymbol).toUpperCase(),
          balance: parseFloat(newBalance) || 0,
          publicAddressEthereum: '',
          publicAddressBitcoin: '',
          identityLocked: true,
          productionMode: 'live',
          blockchainLinked: false,
          lockedToEmail: '',
          lockedAt: new Date().toISOString()
        });
      }
      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1 };
    }

    // 7.5 UPDATE wallets SET balance = ? WHERE id = ?
    if (formattedSql.startsWith('UPDATE wallets SET balance = ? WHERE id = ?')) {
      const [newBalance, id] = params;
      const targetState = this.transactionSnapshot || this.state;

      let found = false;
      targetState.wallets = targetState.wallets.map(w => {
        if (w.id === id) {
          found = true;
          return { ...w, balance: parseFloat(newBalance) };
        }
        return w;
      });

      if (!found) throw new Error(`Wallet not found for id ${id}`);
      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1 };
    }

    // 8. UPDATE users SET kycFullName = ?, ...
    if (formattedSql.startsWith('UPDATE users SET kycFullName = ?')) {
      const [
        kycFullName,
        kycAddress,
        kycCity,
        kycState,
        kycProvince,
        kycPostalCode,
        kycTaxId,
        kycPhone,
        kycVerifiedAt,
        kycLevel,
        id
      ] = params;
      const targetState = this.transactionSnapshot || this.state;

      targetState.users = targetState.users.map(u => {
        if (u.id === id) {
          return {
            ...u,
            kycFullName,
            kycAddress,
            kycCity,
            kycState,
            kycProvince,
            kycPostalCode,
            kycTaxId,
            kycPhone,
            kycVerifiedAt,
            kycLevel: parseInt(kycLevel, 10)
          };
        }
        return u;
      });

      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1 };
    }

    // 8.5 UPDATE users SET kycLevel = ? WHERE id = ?
    if (formattedSql.startsWith('UPDATE users SET kycLevel = ? WHERE id = ?')) {
      const [newKyc, id] = params;
      const targetState = this.transactionSnapshot || this.state;

      targetState.users = targetState.users.map(u => {
        if (u.id === id) {
          return { ...u, kycLevel: parseInt(newKyc, 10) };
        }
        return u;
      });

      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1 };
    }

    // 8.6 UPDATE users SET passwordHash = ?, salt = ? WHERE id = ?
    if (formattedSql.startsWith('UPDATE users SET passwordHash = ?, salt = ? WHERE id = ?')) {
      const [passwordHash, salt, id] = params;
      const targetState = this.transactionSnapshot || this.state;

      let found = false;
      targetState.users = targetState.users.map(u => {
        if (u.id === id) {
          found = true;
          return {
            ...u,
            passwordHash: String(passwordHash || ''),
            salt: String(salt || '')
          };
        }
        return u;
      });

      if (!found) {
        throw new Error(`User not found for id ${id}`);
      }

      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1 };
    }

    // 9. INSERT INTO transactions (id, user_id, type, asset_symbol, amount, fiat_amount, timestamp, details, hash, status, ledger_debit, ledger_credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    if (formattedSql.startsWith('INSERT INTO transactions')) {
      const [id, userId, type, assetSymbol, amount, fiatAmount, timestamp, details, hash, status, ledgerDebit, ledgerCredit] = params;
      const targetState = this.transactionSnapshot || this.state;

      const newTx: DBTransaction = { id, userId, type, assetSymbol, amount, fiatAmount, timestamp, details, hash, status, ledgerDebit, ledgerCredit };
      targetState.transactions.push(newTx);

      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1, insertId: id };
    }

    // 9.5 SELECT FROM transactions ...
    if (formattedSql.startsWith('SELECT') && formattedSql.includes('FROM transactions')) {
      const targetState = this.transactionSnapshot || this.state;
      let txs = [...targetState.transactions];

      if (formattedSql.includes('WHERE user_id = ?')) {
        const [userId] = params;
        txs = txs.filter(t => t.userId === userId);
      } else if (formattedSql.includes('WHERE id = ?')) {
        const [id] = params;
        txs = txs.filter(t => t.id === id);
      } else if (formattedSql.includes('WHERE hash = ? OR id = ?')) {
        const [p1, p2] = params;
        txs = txs.filter(t => t.hash === p1 || t.id === p2 || t.id === p1 || t.hash === p2);
      } else if (formattedSql.includes('WHERE type = ? AND status = ?')) {
        const [type, status] = params;
        txs = txs.filter(t => t.type === type && t.status === status);
      }

      if (formattedSql.includes('ORDER BY timestamp DESC') || formattedSql.includes('ORDER BY created_at DESC')) {
        txs.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
      }

      const limitMatch = formattedSql.match(/LIMIT\s+(\d+)/i);
      if (limitMatch) {
        txs = txs.slice(0, parseInt(limitMatch[1], 10));
      }

      return txs.map(t => ({
        id: t.id,
        userId: t.userId,
        type: t.type,
        asset_symbol: t.assetSymbol,
        assetSymbol: t.assetSymbol,
        amount: t.amount,
        fiat_amount: t.fiatAmount,
        fiatAmount: t.fiatAmount,
        timestamp: t.timestamp,
        details: t.details,
        hash: t.hash,
        status: t.status,
        ledger_debit: t.ledgerDebit,
        ledger_credit: t.ledgerCredit
      }));
    }

    // 10. UPDATE transactions ...
    if (formattedSql.startsWith('UPDATE transactions SET')) {
      const targetState = this.transactionSnapshot || this.state;

      // Pattern A: UPDATE transactions SET status = ?, details = ? WHERE id = ?
      if (formattedSql.startsWith('UPDATE transactions SET status = ?, details = ? WHERE id = ?')) {
        const [nextStatus, details, id] = params;
        let found = false;
        targetState.transactions = targetState.transactions.map((tx) => {
          if (tx.id === id) {
            found = true;
            return {
              ...tx,
              status: nextStatus as DBTransaction['status'],
              details: String(details || '')
            };
          }
          return tx;
        });
        if (!found) throw new Error(`Transaction not found for id ${id}`);
        if (!this.transactionSnapshot) this.save();
        return { affectedRows: 1 };
      }

      // Pattern B: UPDATE transactions SET status = '...', details = ? WHERE id = ?
      if (formattedSql.includes("status = '") && formattedSql.includes('details = ? WHERE id = ?')) {
        const match = formattedSql.match(/status = '([^']+)'/);
        const nextStatus = match ? match[1] : 'completed';
        const [details, id] = params;
        let found = false;
        targetState.transactions = targetState.transactions.map((tx) => {
          if (tx.id === id) {
            found = true;
            return {
              ...tx,
              status: nextStatus as DBTransaction['status'],
              details: String(details || '')
            };
          }
          return tx;
        });
        if (!found) throw new Error(`Transaction not found for id ${id}`);
        if (!this.transactionSnapshot) this.save();
        return { affectedRows: 1 };
      }

      // Pattern C: UPDATE transactions SET details = ? WHERE id = ?
      if (formattedSql.startsWith('UPDATE transactions SET details = ? WHERE id = ?')) {
        const [details, id] = params;
        let found = false;
        targetState.transactions = targetState.transactions.map((tx) => {
          if (tx.id === id) {
            found = true;
            return {
              ...tx,
              details: String(details || '')
            };
          }
          return tx;
        });
        if (!found) throw new Error(`Transaction not found for id ${id}`);
        if (!this.transactionSnapshot) this.save();
        return { affectedRows: 1 };
      }

      // Pattern D: UPDATE transactions SET status = '...' WHERE hash = ? OR id = ?
      if (formattedSql.includes("status = '") && formattedSql.includes('WHERE hash = ? OR id = ?')) {
        const match = formattedSql.match(/status = '([^']+)'/);
        const nextStatus = match ? match[1] : 'completed';
        const [p1, p2] = params;
        let affected = 0;
        targetState.transactions = targetState.transactions.map((tx) => {
          if (tx.hash === p1 || tx.id === p2 || tx.id === p1 || tx.hash === p2) {
            affected++;
            return {
              ...tx,
              status: nextStatus as DBTransaction['status']
            };
          }
          return tx;
        });
        if (!this.transactionSnapshot) this.save();
        return { affectedRows: affected };
      }

      // Pattern E: UPDATE transactions SET status = '...' WHERE id = ?
      if (formattedSql.includes("status = '") && formattedSql.includes('WHERE id = ?')) {
        const match = formattedSql.match(/status = '([^']+)'/);
        const nextStatus = match ? match[1] : 'completed';
        const [id] = params;
        let found = false;
        targetState.transactions = targetState.transactions.map((tx) => {
          if (tx.id === id) {
            found = true;
            return {
              ...tx,
              status: nextStatus as DBTransaction['status']
            };
          }
          return tx;
        });
        if (!found) throw new Error(`Transaction not found for id ${id}`);
        if (!this.transactionSnapshot) this.save();
        return { affectedRows: 1 };
      }

      throw new Error(`[LEDGER SQL ENGINE] Unsupported transaction update statement: "${sql}"`);
    }

    // 11. INSERT INTO audit_logs (id, user_id, action, timestamp, ip_address, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)
    if (formattedSql.startsWith('INSERT INTO audit_logs')) {
      const [id, userId, action, timestamp, ipAddress, status, details] = params;
      const targetState = this.transactionSnapshot || this.state;

      const newLog: DBAuditLog = { id, userId, action, timestamp, ipAddress, status, details };
      targetState.auditLogs.push(newLog);

      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1, insertId: id };
    }

    // 11.5 SELECT * FROM audit_logs ...
    if (formattedSql.startsWith('SELECT * FROM audit_logs')) {
      const targetState = this.transactionSnapshot || this.state;
      let logs = [...targetState.auditLogs];

      if (formattedSql.includes('WHERE user_id = ?')) {
        const [userId] = params;
        logs = logs.filter(l => l.userId === userId);
      }

      if (formattedSql.includes('ORDER BY timestamp DESC') || formattedSql.includes('ORDER BY created_at DESC')) {
        logs.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
      }

      const limitMatch = formattedSql.match(/LIMIT\s+(\d+)/i);
      if (limitMatch) {
        logs = logs.slice(0, parseInt(limitMatch[1], 10));
      }

      return logs;
    }

    // 13. SELECT * FROM bank_accounts ...
    if (formattedSql.startsWith('SELECT * FROM bank_accounts')) {
      const targetState = this.transactionSnapshot || this.state;
      const bankAccounts = targetState.bankAccounts || [];

      if (formattedSql.includes('WHERE user_id = ?')) {
        const [userId] = params;
        return bankAccounts.filter(b => b.userId === userId);
      }

      return bankAccounts;
    }

    // 13.6 INSERT INTO bank_accounts
    if (formattedSql.startsWith('INSERT INTO bank_accounts')) {
      const [id, userId, accountName, bankName, accountType, routingNumber, accountNumber, balance = 0] = params;
      const targetState = this.transactionSnapshot || this.state;
      if (!targetState.bankAccounts) targetState.bankAccounts = [];
      const newAcc: DBBankAccount = { id, userId, accountName, bankName, accountType, routingNumber, accountNumber, balance: Number(balance) };
      targetState.bankAccounts.push(newAcc);
      if (!this.transactionSnapshot) this.save();
      return { affectedRows: 1, insertId: id };
    }

    // Resilient SELECT fallback for any unhandled read-only query
    if (formattedSql.toUpperCase().startsWith('SELECT')) {
      console.warn(`[LEDGER SQL ENGINE] Unhandled SELECT query: "${sql}". Returning empty result set.`);
      return [];
    }

    throw new Error(`[LEDGER SQL ENGINE] Unsupported SQL statement or syntax: "${sql}"`);
  }

  /**
   * Helper method: Get a transaction by ID
   */
  private reloadFromDiskIfNeeded() {
    if (this.postgres || this.transactionSnapshot) return;
    if (nativeOwnerLedgerPath && preparedTermuxOwnerLedgerPath() !== DB_FILE_PATH) {
      throw new Error('TERMUX_STARTUP_PROTECTED_BINDINGS_CHANGED');
    }
    if (!fs.existsSync(DB_FILE_PATH)) return;

    const stats = fs.statSync(DB_FILE_PATH);
    if (stats.mtimeMs <= this.lastLoadedAt) return;

    const fileContent = this.readLedgerFile();
    this.state = this.normalizeState(JSON.parse(fileContent));
    this.lastPersistedState = this.cloneState(this.state);
    this.lastLoadedAt = stats.mtimeMs;
  }

  public getTransaction(txId: string): DBTransaction | undefined {
    this.reloadFromDiskIfNeeded();
    const targetState = this.transactionSnapshot || this.state;
    return targetState.transactions.find(t => t.id === txId);
  }

  /**
   * Helper method: Update transaction with partial fields
   */
  public updateTransaction(txId: string, updates: Partial<DBTransaction>): void {
    const targetState = this.transactionSnapshot || this.state;
    const index = targetState.transactions.findIndex(t => t.id === txId);
    
    if (index === -1) {
      throw new Error(`Transaction not found: ${txId}`);
    }

    targetState.transactions[index] = {
      ...targetState.transactions[index],
      ...updates
    };

    if (!this.transactionSnapshot) this.save();
  }

  public getIntegrityReport(): LedgerIntegrityReport {
    this.reloadFromDiskIfNeeded();
    const targetState = this.transactionSnapshot || this.state;

    const findings: LedgerIntegrityFinding[] = [];
    const warningFindings: LedgerIntegrityFinding[] = [];

    const addError = (code: string, message: string) => {
      findings.push({ severity: 'error', code, message });
    };
    const addWarning = (code: string, message: string) => {
      warningFindings.push({ severity: 'warning', code, message });
    };

    const userIdSet = new Set<string>();
    const userEmailSet = new Set<string>();
    for (const user of targetState.users) {
      const id = String(user.id || '').trim();
      const email = String(user.email || '').trim().toLowerCase();
      if (!id) addError('USER_ID_MISSING', 'Found user with missing id.');
      if (!email) addError('USER_EMAIL_MISSING', `User ${id || '[unknown]'} is missing email.`);
      if (id) {
        if (userIdSet.has(id)) addError('USER_ID_DUPLICATE', `Duplicate user id detected: ${id}.`);
        userIdSet.add(id);
      }
      if (email) {
        if (userEmailSet.has(email)) addError('USER_EMAIL_DUPLICATE', `Duplicate user email detected: ${email}.`);
        userEmailSet.add(email);
      }
    }

    const walletIdSet = new Set<string>();
    const walletCompositeSet = new Set<string>();
    for (const wallet of targetState.wallets) {
      const walletId = String(wallet.id || '').trim();
      const userId = String(wallet.userId || '').trim();
      const symbol = String(wallet.assetSymbol || '').trim().toUpperCase();
      const balance = Number(wallet.balance);

      if (!walletId) addError('WALLET_ID_MISSING', 'Found wallet with missing id.');
      if (!userId) addError('WALLET_USER_MISSING', `Wallet ${walletId || '[unknown]'} is missing userId.`);
      if (!symbol) addError('WALLET_ASSET_MISSING', `Wallet ${walletId || '[unknown]'} is missing asset symbol.`);
      if (!Number.isFinite(balance)) addError('WALLET_BALANCE_INVALID', `Wallet ${walletId || '[unknown]'} has invalid balance.`);

      if (walletId) {
        if (walletIdSet.has(walletId)) addError('WALLET_ID_DUPLICATE', `Duplicate wallet id detected: ${walletId}.`);
        walletIdSet.add(walletId);
      }

      const composite = `${userId}::${symbol}`;
      if (userId && symbol) {
        if (walletCompositeSet.has(composite)) {
          addError('WALLET_DUPLICATE_ASSET', `Duplicate wallet for user ${userId} and asset ${symbol}.`);
        }
        walletCompositeSet.add(composite);
      }

      if (userId && !userIdSet.has(userId)) {
        addError('WALLET_ORPHAN_USER', `Wallet ${walletId || '[unknown]'} references missing user ${userId}.`);
      }
    }

    const transactionIdSet = new Set<string>();
    const validStatuses = new Set(['pending', 'completed', 'failed', 'processing', 'settled']);
    for (const tx of targetState.transactions) {
      const txId = String(tx.id || '').trim();
      const userId = String(tx.userId || '').trim();
      const status = String(tx.status || '').trim();
      const amount = Number(tx.amount);
      const fiatAmount = Number(tx.fiatAmount);
      const timestamp = Number(tx.timestamp);

      if (!txId) addError('TX_ID_MISSING', 'Found transaction with missing id.');
      if (!userId) addError('TX_USER_MISSING', `Transaction ${txId || '[unknown]'} is missing userId.`);
      if (!Number.isFinite(amount)) addError('TX_AMOUNT_INVALID', `Transaction ${txId || '[unknown]'} has invalid amount.`);
      if (!Number.isFinite(fiatAmount)) addError('TX_FIAT_AMOUNT_INVALID', `Transaction ${txId || '[unknown]'} has invalid fiatAmount.`);
      if (!Number.isFinite(timestamp)) addError('TX_TIMESTAMP_INVALID', `Transaction ${txId || '[unknown]'} has invalid timestamp.`);
      if (!validStatuses.has(status)) addError('TX_STATUS_INVALID', `Transaction ${txId || '[unknown]'} has invalid status ${status || '[empty]'}.`);

      if (txId) {
        if (transactionIdSet.has(txId)) addError('TX_ID_DUPLICATE', `Duplicate transaction id detected: ${txId}.`);
        transactionIdSet.add(txId);
      }

      if (userId && !userIdSet.has(userId)) {
        addWarning('TX_ORPHAN_USER', `Transaction ${txId || '[unknown]'} references missing user ${userId}.`);
      }
    }

    const auditIdSet = new Set<string>();
    for (const log of targetState.auditLogs) {
      const logId = String(log.id || '').trim();
      if (!logId) addError('AUDIT_ID_MISSING', 'Found audit log with missing id.');
      if (logId) {
        if (auditIdSet.has(logId)) addError('AUDIT_ID_DUPLICATE', `Duplicate audit log id detected: ${logId}.`);
        auditIdSet.add(logId);
      }
    }

    return {
      ok: findings.length === 0,
      generatedAt: new Date().toISOString(),
      counts: {
        users: targetState.users.length,
        wallets: targetState.wallets.length,
        transactions: targetState.transactions.length,
        auditLogs: targetState.auditLogs.length,
        yieldDestinations: (targetState.yieldDestinations || []).length,
        integrationApiKeys: (targetState.integrationApiKeys || []).length
      },
      errors: findings,
      warnings: warningFindings
    };
  }
}

export const db = new RelationalLedgerDatabase();
