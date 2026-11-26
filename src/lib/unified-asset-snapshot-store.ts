import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { secretsManager } from './secrets-manager';

interface EncryptedSnapshotFile {
  version: 1;
  algorithm: 'aes-256-gcm';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}
async function getEncryptionKey(salt: Buffer): Promise<Buffer> {
  const secret = await secretsManager.getSecret('SOVEREIGN_ENCRYPTION_KEY') ||
    await secretsManager.getSecret('SOVEREIGN_DB_ENCRYPTION_KEY');
  if (!secret || secret.length < 16) throw new Error('ASSET_SNAPSHOT_ENCRYPTION_KEY_NOT_CONFIGURED');
  return scryptSync(secret, Buffer.concat([Buffer.from('UNIFIED7-ASSET-SNAPSHOT:'), salt]), 32);
}
function snapshotPath(): string {
  return process.env.ASSET_SYNC_SNAPSHOT_PATH || '/data/unified7-asset-snapshots.enc';
}
/** Encrypts the per-user snapshot map before writing to the persistent disk. */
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
  const dir = dirname(path);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tempPath = path + '.tmp';
  await writeFile(tempPath, JSON.stringify(record), { encoding: 'utf8', mode: 0o600 });
  await chmod(tempPath, 0o600);
  await rename(tempPath, path);
  await chmod(path, 0o600);
  return path;
}
/** Returns null for absent/expired snapshots; authentication failures never return plaintext. */
export async function readEncryptedUnifiedAssetSnapshot<T = any>(userId: string, maxAgeMs = 20 * 60 * 1000): Promise<{ snapshot: T; generatedAt: string; ageMs: number } | null> {
  try {
    const record = JSON.parse(await readFile(snapshotPath(), 'utf8')) as EncryptedSnapshotFile;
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
    return { snapshot: snapshot as T, generatedAt, ageMs };
  } catch {
    return null;
  }
}
