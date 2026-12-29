import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const apkPath = path.resolve('public', 'sovereign-app.apk');
const checksumPath = `${apkPath}.sha256`;

if (!existsSync(apkPath) || !existsSync(checksumPath)) {
  throw new Error('Android artifact or checksum manifest is missing.');
}

const declared = readFileSync(checksumPath, 'utf8').trim().split(/\s+/)[0]?.toLowerCase();
const actual = createHash('sha256').update(readFileSync(apkPath)).digest('hex');
if (!declared || actual !== declared) {
  throw new Error('Android artifact SHA-256 mismatch.');
}

console.log(`Android artifact checksum verified: ${actual}`);
