import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { secretsManager } from './secrets-manager';

interface EncryptedSnapshotFile {
  version: 1;
  algorithm: 'aes-256-gcm';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}
export type SnapshotStorageDurability =
  | 'DATA_MOUNT_PRESENT_DURABILITY_UNVERIFIED'
  | 'DATA_PATH_NOT_MOUNTED'
  | 'EPHEMERAL_INSTANCE';

function isWithinPath(candidatePath: string, rootPath: string): boolean {
  const candidate = resolve(candidatePath);
  const root = resolve(rootPath);
  return candidate === root || candidate.startsWith(root + sep);
}

/** Pure mount-info classifier, exported so durability labels can be regression-tested. */
export function classifySnapshotStorageDurability(filePath: string, mountInfo: string): SnapshotStorageDurability {
  const resolvedPath = resolve(filePath);
  if (!isWithinPath(resolvedPath, '/data')) return 'EPHEMERAL_INSTANCE';
  const hasDataMount = mountInfo.split(/\r?\n/).some((line) => {
    const mountPoint = String(line.split(' ')[4] || '').replace(/\\040/g, ' ');
    return Boolean(mountPoint && isWithinPath(resolvedPath, mountPoint) && isWithinPath(mountPoint, '/data'));
  });
  return hasDataMount ? 'DATA_MOUNT_PRESENT_DURABILITY_UNVERIFIED' : 'DATA_PATH_NOT_MOUNTED';
}

export function getSnapshotStorageDurability(filePath: string): SnapshotStorageDurability {
  let mountInfo = '';
  try {
    mountInfo = readFileSync('/proc/self/mountinfo', 'utf8');
  } catch {
    // Missing mount metadata must never be treated as proof of persistence.
  }
  return classifySnapshotStorageDurability(filePath, mountInfo);
}

async function getEncryptionKey(salt: Buffer): Promise<Buffer> {
  const secret = await secretsManager.getSecret('SOVEREIGN_ENCRYPTION_KEY') ||
    await secretsManager.getSecret('SOVEREIGN_DB_ENCRYPTION_KEY');
  if (!secret || secret.length < 16) throw new Error('ASSET_SNAPSHOT_ENCRYPTION_KEY_NOT_CONFIGURED');
  return scryptSync(secret, Buffer.concat([Buffer.from('UNIFIED7-ASSET-SNAPSHOT:'), salt]), 32);
}
let activeSnapshotPath: string | null = null;
function snapshotPath(): string {
  return activeSnapshotPath || process.env.ASSET_SYNC_SNAPSHOT_PATH || '/data/unified7-asset-snapshots.enc';
}
function ephemeralSnapshotPath(): string {
  return '/tmp/unified7-asset-snapshots.enc';
}
async function writeEncryptedRecord(path: string, record: EncryptedSnapshotFile): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tempPath = path + '.' + randomBytes(8).toString('hex') + '.tmp';
  await writeFile(tempPath, JSON.stringify(record), { encoding: 'utf8', mode: 0o600 });
  await chmod(tempPath, 0o600);
  await rename(tempPath, path);
  await chmod(path, 0o600);
}
/** Encrypts the per-user snapshot map. The default /data path is persistent only when a disk is attached; Free fallback is ephemeral. */
export async function saveEncryptedUnifiedAssetSnapshots(payload: unknown): Promise<string> {
  const path = snapshotPath();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await getEncryptionKey(salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const record: EncryptedSnapshotFile = {
    version: 1, algorithm: 'aes-256-gcm', salt: salt.toString('hex'),
    iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'),
    ciphertext: ciphertext.toString('base64')
  };
  try {
    await writeEncryptedRecord(path, record);
    activeSnapshotPath = path;
    return path;
  } catch (error) {
    // Render Free has no persistent /data disk. Keep an encrypted, instance-local
    // cache in /tmp so the worker and API can share observations until restart.
    if (process.env.ASSET_SYNC_SNAPSHOT_PATH || path !== '/data/unified7-asset-snapshots.enc') throw error;
    const fallback = ephemeralSnapshotPath();
    await writeEncryptedRecord(fallback, record);
    activeSnapshotPath = fallback;
    return fallback;
  }
}
/** Returns null for absent/expired snapshots; authentication failures never return plaintext. */
export async function readEncryptedUnifiedAssetSnapshot<T = any>(userId: string, maxAgeMs = 20 * 60 * 1000): Promise<{ snapshot: T; generatedAt: string; ageMs: number; storageDurability: SnapshotStorageDurability } | null> {
  try {
    let serialized: string;
    let usedPath = snapshotPath();
    try {
      serialized = await readFile(usedPath, 'utf8');
    } catch (primaryReadError) {
      if (process.env.ASSET_SYNC_SNAPSHOT_PATH || activeSnapshotPath) throw primaryReadError;
      usedPath = ephemeralSnapshotPath();
      serialized = await readFile(usedPath, 'utf8');
    }
    const record = JSON.parse(serialized) as EncryptedSnapshotFile;
    if (record.version !== 1 || record.algorithm !== 'aes-256-gcm') return null;
    const salt = Buffer.from(record.salt, 'hex');
    const iv = Buffer.from(record.iv, 'hex');
    const key = await getEncryptionKey(salt);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(Buffer.from(record.tag, 'hex'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, 'base64')),
      decipher.final()
    ]).toString('utf8');
    const payload = JSON.parse(plaintext);
    const generatedAt = String(payload?.generatedAt || '');
    const ageMs = Date.now() - Date.parse(generatedAt);
    const snapshot = payload?.users?.[userId];
    if (!snapshot || !Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) return null;
    return { snapshot: snapshot as T, generatedAt, ageMs, storageDurability: getSnapshotStorageDurability(usedPath) };
  } catch {
    return null;
  }
}
