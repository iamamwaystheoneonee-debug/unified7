import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EncryptedStorage } from './encrypted-db.js';

type Owner = { userId: string; sessionId: string; address: string };
type Challenge = Owner & { id: string; message: string; expiresAt: number };
type Config = { directory: string; encryptionKey: string };
type PinRecord = { version: 1; userId: string; address: string; salt: string; verifier: string; enrolledAt: string };
const addressPattern = /^0x[0-9a-f]{40}$/i;
const pinPattern = /^\d{8,32}$/;

export function isLoopback(value: string): boolean {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost', '[::1]'].includes(value.toLowerCase());
}

/** Dedicated local account-auth storage; never writes the financial ledger. */
export function pinEnrollmentConfig(env: NodeJS.ProcessEnv = process.env): Config | null {
  const bindHost = env.SOVEREIGN_BIND_HOST || (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  if (!isLoopback(bindHost) || env.SOVEREIGN_LEDGER_BACKEND === 'postgres') return null;
  const ledger = String(env.SOVEREIGN_DB_FILE_PATH || '').trim();
  const directory = String(env.U7_PIN_STORE_DIR || '').trim() || (ledger ? path.join(path.dirname(path.resolve(ledger)), 'u7-pin') : '');
  const encryptionKey = String(env.SOVEREIGN_DB_ENCRYPTION_KEY || env.SOVEREIGN_ENCRYPTION_KEY || '');
  if (!directory || encryptionKey.length < 32) return null;
  return { directory: path.resolve(directory), encryptionKey };
}

/** Match the existing registered ETH wallet, not an arbitrary watch address. */
export function registeredPinWallet(userId: string, rows: readonly Record<string, unknown>[]): string | null {
  const wallets = rows.filter(w => w.userId === userId && String(w.assetSymbol).toUpperCase() === 'ETH' &&
    w.identityLocked === true && w.blockchainLinked === true && w.productionMode === 'live');
  if (wallets.length !== 1) return null;
  const address = String(wallets[0].publicAddressEthereum || '').toLowerCase();
  if (!addressPattern.test(address) || /^0x0{40}$/.test(address) || address === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') return null;
  return address;
}

function fileFor(config: Config, userId: string): string {
  return path.join(config.directory, crypto.createHash('sha256').update(userId).digest('hex') + '.enc');
}

function readRecord(config: Config, userId: string): PinRecord | null {
  const file = fileFor(config, userId);
  try {
    if (!fs.lstatSync(file).isFile()) throw new Error('PIN_STORE_UNAVAILABLE');
    const raw = EncryptedStorage.readEncryptedFile(file, config.encryptionKey);
    if (!raw) throw new Error('PIN_STORE_UNAVAILABLE');
    const parsed = JSON.parse(raw) as PinRecord;
    if (parsed.version !== 1 || parsed.userId !== userId || !addressPattern.test(parsed.address) ||
        !/^[0-9a-f]{32}$/.test(parsed.salt) || !/^[0-9a-f]{64}$/.test(parsed.verifier)) throw new Error('PIN_STORE_UNAVAILABLE');
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('PIN_STORE_UNAVAILABLE');
  }
}

export function pinEnrollmentStatus(config: Config, owner: Owner): { enrolled: boolean; walletChanged: boolean } {
  const record = readRecord(config, owner.userId);
  return { enrolled: Boolean(record), walletChanged: Boolean(record && record.address !== owner.address) };
}

export class PinEnrollmentService {
  private challenges = new Map<string, Challenge>();
  private readonly verifySignature: (message: string, signature: string) => string;
  private readonly now: () => number;
  constructor(verifySignature: (message: string, signature: string) => string, now = () => Date.now()) {
    this.verifySignature = verifySignature;
    this.now = now;
  }

  challenge(config: Config, owner: Owner) {
    if (readRecord(config, owner.userId)) throw new Error('PIN_ALREADY_ENROLLED');
    if (!owner.userId || !owner.sessionId || !addressPattern.test(owner.address)) throw new Error('PIN_OWNER_REQUIRED');
    const now = this.now();
    for (const [id, challenge] of this.challenges) if (challenge.expiresAt <= now) this.challenges.delete(id);
    // Only one current challenge per authenticated session; bound storage.
    for (const [id, challenge] of this.challenges) if (challenge.sessionId === owner.sessionId) this.challenges.delete(id);
    if (this.challenges.size >= 1024) throw new Error('PIN_CHALLENGE_LIMIT');
    const id = crypto.randomUUID();
    const expiresAt = now + 120_000;
    const message = ['UNIFIED7 local PIN enrollment', 'This signature authorizes PIN enrollment only; no transaction is authorized.',
      'Wallet: ' + owner.address, 'Challenge: ' + id, 'Expires: ' + new Date(expiresAt).toISOString()].join('\n');
    this.challenges.set(id, { ...owner, id, message, expiresAt });
    return { challengeId: id, message, expiresAt, walletAddress: owner.address };
  }

  enroll(config: Config, owner: Owner, input: { challengeId: unknown; signature: unknown; pin: unknown }) {
    if (typeof input.pin !== 'string' || !pinPattern.test(input.pin)) throw new Error('PIN_FORMAT_INVALID');
    if (typeof input.challengeId !== 'string' || typeof input.signature !== 'string' ||
        !/^0x[0-9a-f]{130}$/i.test(input.signature)) throw new Error('PIN_CHALLENGE_INVALID');
    const challenge = this.challenges.get(input.challengeId);
    if (!challenge || challenge.userId !== owner.userId || challenge.sessionId !== owner.sessionId || challenge.address !== owner.address ||
        challenge.expiresAt <= this.now()) throw new Error('PIN_CHALLENGE_INVALID');
    // Consume only after matching the current authenticated account/session. No replay.
    this.challenges.delete(input.challengeId);
    let recovered: string;
    try { recovered = this.verifySignature(challenge.message, input.signature).toLowerCase(); }
    catch { throw new Error('PIN_SIGNATURE_INVALID'); }
    if (recovered !== owner.address) throw new Error('PIN_SIGNATURE_INVALID');
    if (readRecord(config, owner.userId)) throw new Error('PIN_ALREADY_ENROLLED');

    const salt = crypto.randomBytes(16).toString('hex');
    const pepper = crypto.createHmac('sha256', config.encryptionKey).update('UNIFIED7 local PIN verifier v1').digest();
    const verifier = crypto.scryptSync(input.pin, Buffer.concat([Buffer.from(salt, 'hex'), pepper]), 32).toString('hex');
    const record: PinRecord = { version: 1, userId: owner.userId, address: owner.address, salt, verifier,
      enrolledAt: new Date(this.now()).toISOString() };
    // The sidecar is created once, atomically and without overwriting an existing verifier.
    fs.mkdirSync(config.directory, { recursive: true, mode: 0o700 });
    if (!fs.lstatSync(config.directory).isDirectory()) throw new Error('PIN_STORE_UNAVAILABLE');
    const file = fileFor(config, owner.userId);
    const temp = file + '.' + crypto.randomUUID() + '.tmp';
    try {
      const fd = fs.openSync(temp, 'wx', 0o600);
      try { fs.writeFileSync(fd, EncryptedStorage.encrypt(JSON.stringify(record), config.encryptionKey), 'utf8'); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      try { fs.linkSync(temp, file); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('PIN_ALREADY_ENROLLED'); throw error; }
      // Re-open the committed encrypted verifier before reporting enrollment.
      const readback = readRecord(config, owner.userId);
      if (readback?.verifier !== verifier) throw new Error('PIN_STORE_UNAVAILABLE');
      return { enrolled: true };
    } finally {
      try { fs.unlinkSync(temp); } catch { /* preserve committed verifier */ }
    }
  }
}
