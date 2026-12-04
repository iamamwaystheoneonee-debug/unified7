const fs = require('fs');
const path = require('path');

function read(relativePath) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const server = read('server.ts');
const wireStart = server.indexOf("app.get('/verify-wire/:ref'");
const wireEnd = server.indexOf("// Wise & Coinbase balance endpoints", wireStart);
assert(wireStart >= 0 && wireEnd > wireStart, 'Public wire verification route must remain present and bounded.');
const wireRoute = server.slice(wireStart, wireEnd);
assert(wireRoute.includes('status(503)'), 'Wire verification must fail closed until external proof is implemented.');
assert(!/HMAC INTEGRITY SEAL VERIFIED|RECONCILED ON LEDGER|5000000/.test(wireRoute), 'Wire verification must not synthesize proof or amounts.');
assert(!server.includes('sovereign-production-master-secret-seed'), 'Production must not contain a deterministic secret seed.');
assert(server.includes('Secret-dependent operations remain disabled'), 'Missing production secrets must disable dependent operations.');

const receipt = read('src/lib/wire-receipt-generator.ts');
assert(receipt.includes('WIRE_RECEIPT_HMAC_SECRET_NOT_CONFIGURED'), 'Wire receipts must require a dedicated HMAC secret.');
assert(receipt.includes('DRAFT ONLY'), 'Generated wire documents must be labeled as drafts.');
assert(!/1815740|05012|1183326|ROYCCAT2/.test(receipt), 'Personal bank coordinates must not be hard-coded in receipt source.');

const statement = read('src/lib/monthly-statement-generator.ts');
const worker = read('src/lib/audit-seal-worker.ts');
assert(!statement.includes('sov_db_enc_key_998822110099887766554433221100'), 'Statements must not use a hard-coded HMAC key.');
assert(!worker.includes('sov_db_enc_key_998822110099887766554433221100'), 'Audit worker must not use a hard-coded HMAC key.');

for (const file of [
  'scripts/decrypt_backups.cjs',
  'scripts/dump_decrypted_ledger.cjs',
  'scripts/decrypt_coinbase_ledger.cjs',
  'scripts/finalize-stuck-transaction.ts'
]) {
  const source = read(file);
  assert(!source.includes('315985bb5067699f8ffa691448877af63d21782475d1586f0a58462059dafe02'), file + ' must not contain a committed backup key.');
  assert(!source.includes('production-encryption-key-32-chars-minimum-value'), file + ' must not contain a committed placeholder key.');
}
assert(read('scripts/finalize-stuck-transaction.ts').includes('LEGACY_FINALIZER_DISABLED'), 'Unsafe one-off payout finalizer must remain disabled.');
assert(!read('scripts/backup-ledger.ts').includes('fs.unlinkSync'), 'Ledger backup retention must not automatically delete historical backups.');

console.log('Production security regression checks passed.');
