import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, type DBAutoSortFile } from '../src/db/ledger.js';
import { AUTOSORT_CATEGORIES, detectAutoSortMetadata } from '../server/autosort-classifier.js';
import { secretsManager } from '../src/lib/secrets-manager.js';

export const autosortRouter = express.Router();

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BATCH_BYTES = 12 * 1024 * 1024;
const MAX_BATCH_FILES = 10;

function requireOwner(req: any, res: any, next: any) {
  if (!req.user?.id) return res.status(401).json({ success: false, error: 'AUTHENTICATION_REQUIRED' });
  next();
}
autosortRouter.use(requireOwner);

async function encryptionKey(): Promise<Buffer | null> {
  let secretName = process.env.SOVEREIGN_DB_ENCRYPTION_KEY
    ? 'SOVEREIGN_DB_ENCRYPTION_KEY'
    : process.env.SOVEREIGN_ENCRYPTION_KEY
      ? 'SOVEREIGN_ENCRYPTION_KEY'
      : 'SOVEREIGN_DB_ENCRYPTION_KEY';
  let secret = String(process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  if (!secret) {
    secret = String(await secretsManager.getSecret(secretName) || '').trim();
    if (!secret && secretName === 'SOVEREIGN_DB_ENCRYPTION_KEY') {
      secretName = 'SOVEREIGN_ENCRYPTION_KEY';
      secret = String(await secretsManager.getSecret(secretName) || '').trim();
    }
  }
  if (secret.length < 32) return null;
  // Keep a GCP-resolved key available to the existing ledger persistence layer too.
  // The secret remains server-side and is never returned by this API.
  if (!process.env.SOVEREIGN_DB_ENCRYPTION_KEY && !process.env.SOVEREIGN_ENCRYPTION_KEY) {
    secretsManager.setSecretInMemory(secretName, secret);
  }
  return crypto.scryptSync(secret, 'UNIFIED7-AUTOSORT-FILE-V1', 32);
}

function storageRoot(): string {
  const configured = String(process.env.SOVEREIGN_AUTOSORT_DIR || '').trim();
  if (configured) return path.resolve(configured);
  const configuredDb = String(process.env.SOVEREIGN_DB_FILE_PATH || '').trim();
  if (configuredDb) {
    const dbPath = path.resolve(process.cwd(), configuredDb);
    if (dbPath.startsWith('/data' + path.sep)) return path.join(path.dirname(dbPath), 'autosort-files');
  }
  return path.join(process.cwd(), 'data', 'autosort-files');
}

function ownerDirectory(userId: string): string {
  const ownerKey = crypto.createHash('sha256').update(userId).digest('hex').slice(0, 24);
  return path.join(storageRoot(), ownerKey);
}

function sanitizeName(value: unknown): string {
  const raw = path.win32.basename(String(value || 'untitled').replace(/\\/g, '/'));
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  return (clean || 'untitled').slice(0, 180);
}

function sanitizeRelativePath(value: unknown, fallback: string): string {
  const parts = String(value || fallback).replace(/\\/g, '/').split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .map((part) => part.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120));
  return parts.join('/').slice(0, 500) || fallback;
}

function encryptBytes(plain: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from('U7AS1'), iv, cipher.getAuthTag(), encrypted]);
}

function decryptBytes(envelope: Buffer, key: Buffer): Buffer {
  if (envelope.length < 33 || envelope.subarray(0, 5).toString('ascii') !== 'U7AS1') {
    throw new Error('AUTOSORT_FILE_ENVELOPE_INVALID');
  }
  const iv = envelope.subarray(5, 17);
  const tag = envelope.subarray(17, 33);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(envelope.subarray(33)), decipher.final()]);
}

function safeAudit(userId: string, action: string, details: Record<string, unknown>, req: any) {
  db.appendAuditLog({
    id: 'autosort-audit-' + crypto.randomUUID(),
    userId,
    action,
    timestamp: Date.now(),
    ipAddress: String(req.ip || '').slice(0, 80),
    status: 'success',
    details: JSON.stringify(details)
  });
}

function publicRecord(record: DBAutoSortFile) {
  const { storedName, userId, ...safe } = record;
  return safe;
}

autosortRouter.get('/status', async (_req: any, res: any) => {
  const root = storageRoot();
  const underData = root === '/data' || root.startsWith('/data' + path.sep);
  let persistentMountAvailable = false;
  try {
    const mounts = fs.readFileSync('/proc/mounts', 'utf8').split('\\n');
    persistentMountAvailable = mounts.some((line) => line.split(' ')[1] === '/data');
  } catch { /* a missing mount table means persistence is unverified */ }
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    success: true,
    encryptionConfigured: Boolean(await encryptionKey()),
    storageMode: underData && persistentMountAvailable ? 'configured_data_mount' : 'local_or_unverified_storage',
    persistentMountAvailable,
    maxFileBytes: MAX_FILE_BYTES,
    maxBatchBytes: MAX_BATCH_BYTES,
    maxBatchFiles: MAX_BATCH_FILES,
    googleDriveImport: 'NOT_YET_CONNECTED'
  });
});

autosortRouter.get('/files', (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ success: true, categories: AUTOSORT_CATEGORIES, files: db.listAutoSortFiles(String(req.user.id)) });
});

autosortRouter.post('/upload', async (req: any, res: any) => {
  const key = await encryptionKey();
  if (!key) return res.status(503).json({ success: false, error: 'AUTOSORT_ENCRYPTION_KEY_UNAVAILABLE', message: 'Configure a strong database encryption key before storing uploaded files.' });
  const files = req.body?.files;
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_BATCH_FILES) {
    return res.status(400).json({ success: false, error: 'INVALID_FILE_BATCH', message: `Upload between 1 and ${MAX_BATCH_FILES} files per batch.` });
  }

  const userId = String(req.user.id);
  const knownHashes = new Set(db.listAutoSortFiles(userId).map((item: any) => item.sha256));
  const batchId = 'autosort-' + crypto.randomUUID();
  const records: DBAutoSortFile[] = [];
  const createdPaths: string[] = [];
  let totalBytes = 0;

  try {
    const dir = ownerDirectory(userId);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

    for (const item of files) {
      const originalName = sanitizeName(item?.originalName);
      const relativePath = sanitizeRelativePath(item?.relativePath, originalName);
      const encoded = String(item?.contentBase64 || '').replace(/\s/g, '');
      if (!encoded || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
        throw new Error('INVALID_BASE64_FILE_CONTENT');
      }
      const buffer = Buffer.from(encoded, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_FILE_BYTES || buffer.toString('base64') !== encoded) {
        throw new Error('FILE_SIZE_OR_ENCODING_INVALID');
      }
      totalBytes += buffer.length;
      if (totalBytes > MAX_BATCH_BYTES) throw new Error('BATCH_SIZE_LIMIT_EXCEEDED');
      if (Number(item?.sizeBytes) !== buffer.length) throw new Error('FILE_SIZE_MISMATCH');

      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      if (knownHashes.has(sha256)) continue;
      knownHashes.add(sha256);

      const id = 'asf-' + crypto.randomUUID();
      const storedName = id + '.u7enc';
      const destination = path.resolve(dir, storedName);
      if (!destination.startsWith(dir + path.sep)) throw new Error('INVALID_STORAGE_PATH');
      fs.writeFileSync(destination, encryptBytes(buffer, key), { flag: 'wx', mode: 0o600 });
      createdPaths.push(destination);

      const mimeType = String(item?.mimeType || 'application/octet-stream').slice(0, 120);
      const detected = detectAutoSortMetadata({ originalName, relativePath, mimeType, buffer });
      records.push({
        id, userId, originalName, relativePath, storedName, mimeType,
        sizeBytes: buffer.length, sha256, category: detected.category,
        confidence: detected.confidence, reasons: detected.reasons,
        metadata: detected.metadata, currencies: detected.currencies,
        walletAddresses: detected.walletAddresses, preview: detected.preview,
        previewRedacted: detected.previewRedacted, createdAt: new Date().toISOString()
      });
    }

    const inserted = db.addAutoSortFiles(userId, records);
    const insertedIds = new Set(inserted.map((item) => item.id));
    for (const record of records) {
      if (!insertedIds.has(record.id)) {
        const filePath = path.join(dir, record.storedName);
        try { fs.unlinkSync(filePath); } catch { /* orphan cleanup is best-effort */ }
      }
    }
    safeAudit(userId, 'AUTOSORT_FILES_INGESTED', { batchId, received: files.length, stored: inserted.length }, req);
    res.status(201).json({
      success: true, batchId, received: files.length, stored: inserted.length,
      duplicatesSkipped: files.length - inserted.length,
      files: inserted.map(publicRecord)
    });
  } catch (error) {
    for (const filePath of createdPaths) {
      try { fs.unlinkSync(filePath); } catch { /* best-effort cleanup */ }
    }
    const message = error instanceof Error ? error.message : 'AUTOSORT_UPLOAD_FAILED';
    const status = /ENCRYPTION_KEY/.test(message) ? 503 : 400;
    res.status(status).json({ success: false, error: message });
  }
});

autosortRouter.patch('/files/:id/category', (req: any, res: any) => {
  const category = String(req.body?.category || '');
  if (!AUTOSORT_CATEGORIES.includes(category as any)) return res.status(400).json({ success: false, error: 'INVALID_AUTOSORT_CATEGORY' });
  const userId = String(req.user.id);
  const ok = db.updateAutoSortFileCategory(userId, String(req.params.id), category);
  if (!ok) return res.status(404).json({ success: false, error: 'AUTOSORT_FILE_NOT_FOUND' });
  safeAudit(userId, 'AUTOSORT_FILE_RECATEGORIZED', { fileId: String(req.params.id), category }, req);
  res.json({ success: true });
});

autosortRouter.post('/files/:id/import-addresses', (req: any, res: any) => {
  const userId = String(req.user.id);
  const file = db.getAutoSortFile(userId, String(req.params.id));
  if (!file) return res.status(404).json({ success: false, error: 'AUTOSORT_FILE_NOT_FOUND' });
  const addresses = Array.isArray(file.walletAddresses) ? file.walletAddresses : [];
  const valid = addresses.filter((item) =>
    (item.chain === 'ethereum' && /^0x[a-fA-F0-9]{40}$/.test(item.address)) ||
    (item.chain === 'bitcoin' && /^bc1[a-zA-HJ-NP-Z0-9]{25,59}$/.test(item.address)) ||
    (item.chain === 'solana' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.address))
  );
  if (!valid.length) return res.json({ success: true, imported: 0, message: 'No supported public addresses were detected.' });
  const imported = db.registerWatchAddresses(userId, valid as any);
  safeAudit(userId, 'AUTOSORT_PUBLIC_ADDRESSES_IMPORTED_AS_WATCH_ONLY', { fileId: file.id, imported }, req);
  res.json({ success: true, imported, ownership: 'UNVERIFIED_PUBLIC_WATCH_ADDRESSES', balancesChanged: false });
});

autosortRouter.get('/files/:id/download', async (req: any, res: any) => {
  const key = await encryptionKey();
  if (!key) return res.status(503).json({ success: false, error: 'AUTOSORT_ENCRYPTION_KEY_UNAVAILABLE' });
  const userId = String(req.user.id);
  const file = db.getAutoSortFile(userId, String(req.params.id));
  if (!file) return res.status(404).json({ success: false, error: 'AUTOSORT_FILE_NOT_FOUND' });
  try {
    const dir = ownerDirectory(userId);
    const resolved = path.resolve(dir, file.storedName);
    if (!resolved.startsWith(dir + path.sep)) return res.status(400).json({ success: false, error: 'INVALID_STORAGE_PATH' });
    const plain = decryptBytes(fs.readFileSync(resolved), key);
    if (crypto.createHash('sha256').update(plain).digest('hex') !== file.sha256) {
      return res.status(409).json({ success: false, error: 'AUTOSORT_FILE_INTEGRITY_MISMATCH' });
    }
    res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(plain);
  } catch {
    res.status(404).json({ success: false, error: 'AUTOSORT_FILE_UNAVAILABLE_OR_DECRYPTION_FAILED' });
  }
});

autosortRouter.delete('/files/:id', (req: any, res: any) => {
  const userId = String(req.user.id);
  const existing = db.getAutoSortFile(userId, String(req.params.id));
  if (!existing) return res.status(404).json({ success: false, error: 'AUTOSORT_FILE_NOT_FOUND' });
  const removed = db.deleteAutoSortFile(userId, existing.id);
  if (!removed) return res.status(404).json({ success: false, error: 'AUTOSORT_FILE_NOT_FOUND' });
  const filePath = path.resolve(ownerDirectory(userId), removed.storedName);
  const dir = ownerDirectory(userId);
  if (filePath.startsWith(dir + path.sep)) {
    try { fs.unlinkSync(filePath); } catch { /* metadata removal remains audited; orphan can be cleaned separately */ }
  }
  safeAudit(userId, 'AUTOSORT_FILE_DELETED', { fileId: removed.id, sha256: removed.sha256 }, req);
  res.json({ success: true });
});

autosortRouter.get('/manifest', (req: any, res: any) => {
  const files = db.listAutoSortFiles(String(req.user.id));
  const categories: Record<string, unknown[]> = Object.fromEntries(AUTOSORT_CATEGORIES.map((category) => [category, []]));
  for (const file of files) (categories[file.category] ||= []).push(file);
  res.setHeader('Content-Disposition', 'attachment; filename="unified7-autosort-manifest.json"');
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ generatedAt: new Date().toISOString(), system: 'UNIFIED7 AutoSort', totalFiles: files.length, categories });
});
