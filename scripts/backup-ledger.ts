import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Non-destructive local backup of the existing ledger file.
 * This preserves the source bytes exactly (encrypted or plaintext) and never
 * prunes older backups. A local backup on Render's ephemeral filesystem is
 * NOT an off-instance disaster-recovery backup.
 */
const configuredPath = String(
  process.env.SOVEREIGN_DB_FILE_PATH ||
  process.env.SOVEREIGN_LEDGER_PATH ||
  path.join('src', 'db', 'database.json')
).trim();
const ledgerPath = path.resolve(process.cwd(), configuredPath);
const backupDir = path.resolve(process.cwd(), 'backups');

function sha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function copyAndSync(source: string, destination: string): void {
  const tempPath = `${destination}.tmp-${process.pid}`;
  const input = fs.openSync(source, 'r');
  let output: number | undefined;
  try {
    output = fs.openSync(tempPath, 'wx', 0o600);
    const buffer = Buffer.alloc(1024 * 1024);
    let position = 0;
    while (true) {
      const bytesRead = fs.readSync(input, buffer, 0, buffer.length, position);
      if (bytesRead === 0) break;
      let written = 0;
      while (written < bytesRead) {
        written += fs.writeSync(output, buffer, written, bytesRead - written);
      }
      position += bytesRead;
    }
    fs.fsyncSync(output);
    fs.closeSync(output);
    output = undefined;
    fs.renameSync(tempPath, destination);
    fs.chmodSync(destination, 0o600);
    const dirFd = fs.openSync(path.dirname(destination), 'r');
    try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
  } catch (error) {
    if (output !== undefined) fs.closeSync(output);
    try { fs.unlinkSync(tempPath); } catch { /* best-effort temp cleanup */ }
    throw error;
  } finally {
    fs.closeSync(input);
  }
}

if (!fs.existsSync(ledgerPath)) {
  console.error('[LEDGER BACKUP] Source ledger file not found; no backup created.');
  process.exit(1);
}
const sourceStats = fs.statSync(ledgerPath);
if (!sourceStats.isFile()) {
  console.error('[LEDGER BACKUP] Configured ledger path is not a regular file.');
  process.exit(1);
}
if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
fs.chmodSync(backupDir, 0o700);

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = path.join(backupDir, `ledger_db_backup_${timestamp}.bin`);
try {
  const sourceHash = sha256(ledgerPath);
  copyAndSync(ledgerPath, backupPath);
  const backupHash = sha256(backupPath);
  const backupSize = fs.statSync(backupPath).size;
  if (sourceHash !== backupHash || sourceStats.size !== backupSize) {
    throw new Error('Backup verification failed: source and backup bytes differ.');
  }
  const manifest = {
    format: 'byte-for-byte-ledger-backup',
    createdAt: new Date().toISOString(),
    sourceFileName: path.basename(ledgerPath),
    backupFileName: path.basename(backupPath),
    sizeBytes: backupSize,
    sha256: backupHash,
    contentInspected: false,
    sourceModifiedAt: sourceStats.mtime.toISOString()
  };
  const manifestPath = `${backupPath}.manifest.json`;
  const manifestFd = fs.openSync(manifestPath, 'wx', 0o600);
  try {
    fs.writeFileSync(manifestFd, JSON.stringify(manifest, null, 2), 'utf8');
    fs.fsyncSync(manifestFd);
  } finally {
    fs.closeSync(manifestFd);
  }
  console.log(`[LEDGER BACKUP] Verified byte-for-byte backup created. sizeBytes=${backupSize} sha256=${backupHash}`);
  console.log('[LEDGER BACKUP] No source files or prior backups were modified or deleted.');
  console.log('[LEDGER BACKUP] IMPORTANT: copy this backup off-instance; local Render storage may be ephemeral.');
} catch (error) {
  console.error('[LEDGER BACKUP] Backup failed verification; preserve source and investigate.', error);
  process.exit(1);
}
