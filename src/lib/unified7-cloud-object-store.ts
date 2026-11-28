/**
 * UNIFIED7 encrypted immutable object-store foundation.
 *
 * This is a single-node disk backend behind a provider-neutral contract, not a
 * distributed cloud service. It is opt-in and refuses paths outside its
 * dedicated /data/unified7-cloud root. It never imports or writes the ledger.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface CloudObjectManifest {
  id: string;
  ownerId: string;
  namespace: string;
  contentType: string;
  byteLength: number;
  sha256: string;
  createdAt: string;
  encryption: 'AES-256-GCM';
  version: 1;
}

export interface PutCloudObject {
  ownerId: string;
  namespace: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface CloudObjectStore {
  put(input: PutCloudObject): Promise<CloudObjectManifest>;
  get(objectId: string, ownerId: string): Promise<{ manifest: CloudObjectManifest; bytes: Buffer }>;
  getManifest(objectId: string, ownerId: string): Promise<CloudObjectManifest>;
}

const ROOT = '/data/unified7-cloud';
const KEY_ENV = 'UNIFIED7_CLOUD_ENCRYPTION_KEY';

function safeSegment(value: string, code: string): string {
  const normalized = String(value || '').trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(normalized) || normalized === '.' || normalized === '..') {
    throw new Error(code);
  }
  return normalized;
}

function encryptionKey(): Buffer {
  const raw = String(process.env[KEY_ENV] || '').trim();
  if (!/^[a-fA-F0-9]{64}$/.test(raw)) throw new Error('CLOUD_ENCRYPTION_KEY_MISSING_OR_INVALID');
  return Buffer.from(raw, 'hex');
}

function encrypt(bytes: Buffer, key: Buffer): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([Buffer.from('U7C1'), nonce, cipher.getAuthTag(), ciphertext]);
}

function decrypt(payload: Buffer, key: Buffer): Buffer {
  if (payload.length < 32 || payload.subarray(0, 4).toString() !== 'U7C1') {
    throw new Error('CLOUD_OBJECT_FORMAT_INVALID');
  }
  const nonce = payload.subarray(4, 16);
  const tag = payload.subarray(16, 32);
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()]);
}

export class EncryptedDiskCloudObjectStore implements CloudObjectStore {
  private constructor(private readonly root: string, private readonly key: Buffer) {}

  static async open(root = ROOT): Promise<EncryptedDiskCloudObjectStore> {
    const resolved = path.resolve(root);
    if (resolved !== ROOT) throw new Error('CLOUD_STORE_ROOT_NOT_ALLOWED');
    const key = encryptionKey();
    await fs.mkdir(path.join(resolved, 'objects'), { recursive: true, mode: 0o700 });
    await fs.mkdir(path.join(resolved, 'manifests'), { recursive: true, mode: 0o700 });
    return new EncryptedDiskCloudObjectStore(resolved, key);
  }

  async put(input: PutCloudObject): Promise<CloudObjectManifest> {
    const ownerId = safeSegment(input.ownerId, 'CLOUD_OWNER_ID_INVALID');
    const namespace = safeSegment(input.namespace, 'CLOUD_NAMESPACE_INVALID');
    const contentType = String(input.contentType || '').trim();
    if (!contentType || contentType.length > 160 || /[\r\n]/.test(contentType)) {
      throw new Error('CLOUD_CONTENT_TYPE_INVALID');
    }
    if (!(input.bytes instanceof Uint8Array)) throw new Error('CLOUD_OBJECT_BYTES_REQUIRED');

    const bytes = Buffer.from(input.bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const id = randomUUID();
    const manifest: CloudObjectManifest = {
      id, ownerId, namespace, contentType, byteLength: bytes.length, sha256,
      createdAt: new Date().toISOString(), encryption: 'AES-256-GCM', version: 1,
    };
    const objectPath = path.join(this.root, 'objects', id + '.blob');
    const manifestPath = path.join(this.root, 'manifests', id + '.json');
    const encrypted = encrypt(bytes, this.key);
    const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8');
    const objectTemp = objectPath + '.' + randomUUID() + '.tmp';
    const manifestTemp = manifestPath + '.' + randomUUID() + '.tmp';

    try {
      await fs.writeFile(objectTemp, encrypted, { flag: 'wx', mode: 0o600 });
      await fs.writeFile(manifestTemp, manifestBytes, { flag: 'wx', mode: 0o600 });
      await fs.rename(objectTemp, objectPath);
      await fs.rename(manifestTemp, manifestPath);
      return manifest;
    } catch (error) {
      await Promise.all([fs.rm(objectTemp, { force: true }), fs.rm(manifestTemp, { force: true })]);
      throw error;
    }
  }

  async getManifest(objectId: string, ownerId: string): Promise<CloudObjectManifest> {
    const id = safeSegment(objectId, 'CLOUD_OBJECT_ID_INVALID');
    const owner = safeSegment(ownerId, 'CLOUD_OWNER_ID_INVALID');
    const raw = await fs.readFile(path.join(this.root, 'manifests', id + '.json'), 'utf8');
    const manifest = JSON.parse(raw) as CloudObjectManifest;
    if (manifest.id !== id || manifest.ownerId !== owner) throw new Error('CLOUD_OBJECT_NOT_FOUND');
    return manifest;
  }

  async get(objectId: string, ownerId: string): Promise<{ manifest: CloudObjectManifest; bytes: Buffer }> {
    const manifest = await this.getManifest(objectId, ownerId);
    const encrypted = await fs.readFile(path.join(this.root, 'objects', manifest.id + '.blob'));
    const bytes = decrypt(encrypted, this.key);
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (bytes.length !== manifest.byteLength || digest !== manifest.sha256) {
      throw new Error('CLOUD_OBJECT_INTEGRITY_CHECK_FAILED');
    }
    return { manifest, bytes };
  }
}
