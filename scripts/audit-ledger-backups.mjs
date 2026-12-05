#!/usr/bin/env node
/**
 * Read-only inventory of candidate UNIFIED7 ledger backups.
 *
 * This tool hashes files and checks sidecar manifests only. It never decrypts,
 * parses ledger payloads, restores files, deletes files, or changes permissions.
 * Run it against a copied backup directory, not against the live ledger path.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
function arg(name, fallback = null) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] ?? fallback : fallback;
}
const rootArg = arg('--root');
const maxFiles = Number(arg('--max-files', '1000'));
const maxDepth = Number(arg('--max-depth', '5'));

if (!rootArg || args.includes('--help') || !Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > 10000 ||
    !Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 12) {
  console.error('Usage: node scripts/audit-ledger-backups.mjs --root <copied-backup-directory> [--max-files 1000] [--max-depth 5]');
  process.exit(2);
}

const root = path.resolve(rootArg);
const rootStat = fs.existsSync(root) ? fs.lstatSync(root) : null;
if (!rootStat || !rootStat.isDirectory() || rootStat.isSymbolicLink()) {
  console.error('[BACKUP AUDIT] Root must be an existing directory and may not be a symlink.');
  process.exit(2);
}

const ignoredDirs = new Set(['.git', 'node_modules', '.cache', 'dist']);
const manifestNames = new Set();
const files = [];
let truncated = false;

function walk(directory, depth) {
  if (depth > maxDepth || files.length >= maxFiles) {
    truncated = true;
    return;
  }
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (files.length >= maxFiles) {
      truncated = true;
      return;
    }
    const fullPath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) walk(fullPath, depth + 1);
      continue;
    }
    if (!entry.isFile()) continue;
    const relativePath = path.relative(root, fullPath).split(path.sep).join('/');
    if (entry.name.endsWith('.manifest.json')) manifestNames.add(relativePath);
    files.push({ fullPath, relativePath });
  }
}
walk(root, 0);

function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  return new Promise((resolve, reject) => {
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

const manifests = new Map();
const manifestWarnings = [];
for (const file of files) {
  if (!manifestNames.has(file.relativePath)) continue;
  try {
    const parsed = JSON.parse(fs.readFileSync(file.fullPath, 'utf8'));
    if (parsed && typeof parsed === 'object' && typeof parsed.backupFileName === 'string') {
      manifests.set(parsed.backupFileName, {
        manifestPath: file.relativePath,
        expectedSha256: typeof parsed.sha256 === 'string' ? parsed.sha256.toLowerCase() :
          typeof parsed.sha256Hash === 'string' ? parsed.sha256Hash.toLowerCase() : null,
        expectedSizeBytes: Number.isSafeInteger(parsed.sizeBytes) ? parsed.sizeBytes : null
      });
    }
  } catch {
    // Report the malformed manifest by filename only; never print its contents.
    manifestWarnings.push({ path: file.relativePath, status: 'INVALID_MANIFEST' });
  }
}

const results = [];
for (const file of files) {
  if (manifestNames.has(file.relativePath)) continue;
  const stat = fs.statSync(file.fullPath);
  const digest = await hashFile(file.fullPath);
  const manifest = manifests.get(path.basename(file.fullPath));
  const hashMatches = manifest?.expectedSha256 ? manifest.expectedSha256 === digest : null;
  const sizeMatches = manifest?.expectedSizeBytes !== null && manifest?.expectedSizeBytes !== undefined
    ? manifest.expectedSizeBytes === stat.size : null;
  results.push({
    path: file.relativePath,
    sizeBytes: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    sha256: digest,
    manifest: manifest ? {
      path: manifest.manifestPath,
      hashMatches,
      sizeMatches,
      status: manifest.invalid ? 'INVALID_MANIFEST' :
        hashMatches === false || sizeMatches === false ? 'MISMATCH' :
        hashMatches === true && sizeMatches === true ? 'MATCHED' : 'INCOMPLETE'
    } : { status: 'NO_SIDECAR_MANIFEST' }
  });
}

const report = {
  tool: 'unified7-read-only-ledger-backup-inventory',
  generatedAt: new Date().toISOString(),
  root: path.basename(root),
  filesScanned: results.length,
  truncated,
  manifestWarnings,
  scope: 'metadata-and-sha256-only; no decryption, ledger parsing, restore, or mutation',
  candidates: results
};
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
if (results.length === 0) process.exitCode = 3;
