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
assert(!server.includes('mlaframboisemm@gmail.com') && !server.includes('+19057184275') && !server.includes('bc1q9057184275marcel001'), 'Server source must not contain hard-coded owner contact or wallet identifiers.');
assert(!server.includes('W5UGWC7OEGZ44N4Q6APIAPLI'), 'Server source must not contain a hard-coded MFA seed.');
assert(!server.includes('Auto-upgraded sovereign operator'), 'Admin status must never auto-upgrade KYC.');
assert(server.includes('SECURE_PASSWORD_RESET_NOT_CONFIGURED'), 'Password reset must fail closed until recovery tokens are verified.');
assert(server.includes('AUTHORIZATION_CODE_EXCHANGE_NOT_CONFIGURED'), 'OAuth session exchange must not issue sessions from unverified codes.');
assert(server.includes('if (!IS_PRODUCTION && ENABLE_DEV_TEST_TOKEN)'), 'Development test-token route must be disabled in production.');
assert(server.includes('WISE_WEBHOOK_RECONCILIATION_DISABLED'), 'Wise webhook processing must fail closed until signature and user mapping checks exist.');
assert(server.includes('PLAID_ADAPTER_NOT_CONNECTED'), 'Plaid linking must fail closed until per-user token storage is implemented.');
assert(server.includes('LEGACY_COINBASE55_ADAPTER_DISABLED'), 'Legacy Coinbase55 endpoints must not expose global account data.');
assert(server.includes('SOVEREIGN_TRADE_PROVIDER_REQUIRED') && server.includes('SOVEREIGN_CONVERSION_PROVIDER_REQUIRED'), 'Synthetic sovereign trade and conversion routes must be disabled.');
assert(server.includes('securityAnswerHash') && server.includes('crypto.scryptSync') && server.includes('bankAccountLast4'), 'E-transfer security answers must be hashed and full account numbers must not be stored in new records.');
const checkoutStart = server.indexOf("async function finalizeStripeCheckoutSession");
const checkoutEnd = server.indexOf("async function finalizeStripePaymentIntent", checkoutStart);
const checkoutFinalizer = server.slice(checkoutStart, checkoutEnd);
const intentStart = checkoutEnd;
const intentEnd = server.indexOf("const CANADIAN_BANK_PORTAL_URLS", intentStart);
const intentFinalizer = server.slice(intentStart, intentEnd);
assert(checkoutFinalizer.includes("payment_status !== 'paid'") && checkoutFinalizer.includes("UPDATE wallets SET balance = ?") && !checkoutFinalizer.includes("INSERT INTO wallets"), 'Stripe Checkout deposits must credit only paid sessions into an existing wallet.');
assert(intentFinalizer.includes("status !== 'succeeded'") && intentFinalizer.includes("UPDATE wallets SET balance = ?") && !intentFinalizer.includes("INSERT INTO wallets") && !intentFinalizer.includes("Math.max(1"), 'Stripe PaymentIntents must credit only succeeded payments with validated metadata.');
assert(server.includes('STRIPE_REFUND_RECONCILIATION_REQUIRED') && server.includes('STRIPE_PAYOUT_RECONCILIATION_REQUIRED'), 'Unimplemented Stripe refunds and payouts must not be acknowledged as reconciled.');
assert(server.includes('READ_ONLY_COMPARISON') && server.includes('USER_LEDGER_ONLY'), 'Stripe platform balances must remain separate from customer wallet balances.');
const txStatusStart = server.indexOf("app.get('/api/transactions/status'");
const txStatusEnd = server.indexOf("\napp.", txStatusStart + 10);
const txStatusRoute = server.slice(txStatusStart, txStatusEnd);
assert(txStatusRoute.includes('requireAuth') && txStatusRoute.includes('WHERE user_id = ?') && !txStatusRoute.includes('75_000') && !txStatusRoute.includes('setTimeout'), 'Transaction status must be authenticated, user-scoped, and never time-auto-completed.');
const txTrackStart = server.indexOf("app.post('/api/transactions/track'");
const txTrackEnd = server.indexOf("app.post('/api/transactions/speed-up'", txTrackStart);
const txTrackRoute = server.slice(txTrackStart, txTrackEnd);
assert(txTrackRoute.includes('ACTUAL_TRANSACTION_PROOF_REQUIRED') && txTrackRoute.includes("'pending'") && !txTrackRoute.includes('randomBytes(32)'), 'Transaction tracking must require an actual external hash and remain pending.');
const walletSendStart = server.indexOf("app.post('/api/wallet/send'");
const walletSendEnd = server.indexOf("app.post('/api/wallet/settle-broadcast'", walletSendStart);
const walletSendRoute = server.slice(walletSendStart, walletSendEnd);
assert(walletSendRoute.includes('IDEMPOTENCY_KEY_REQUIRED') && walletSendRoute.includes('wallet_send_') && walletSendRoute.includes('INSERT INTO transactions') && walletSendRoute.includes('UPDATE transactions SET hash'), 'Treasury sends must be idempotent and persisted before/after broadcast.');
assert(walletSendRoute.includes("['BTC', 'ETH']") && !walletSendRoute.includes("activeAsset === 'USDC'"), 'Treasury send must not treat ERC-20 tokens as native ETH.');
assert(server.includes("action === 'wallet_send'") && server.includes("existing.hash === dbtx.hash"), 'Wallet send history must be user-scoped and deduplicated by actual transaction hash.');

assert(server.includes('PROVIDER_REPLACEMENT_TX_NOT_IMPLEMENTED') && server.includes('DESTRUCTIVE_RESET_DISABLED') && server.includes('LEDGER_SYNC_NOT_IMPLEMENTED'), 'Synthetic acceleration, runtime reset, and fake auto-sync must fail closed.');
assert(server.includes('LEDGER_MAINTENANCE_DISABLED') && server.includes('LEDGER_KEY_ROTATION_DISABLED'), 'Runtime ledger migration and key rotation must remain disabled pending operator recovery.');
assert(server.includes("app.get('/api/admin/maintenance', requireAuth, requireMfa") && server.includes("if (!isAdminRequest(req))"), 'Admin maintenance endpoints must require authenticated admin access.');



const tradeStart = server.indexOf("app.post('/api/coinbase/trade'");
const tradeEnd = server.indexOf("app.post('/api/coinbase/send'", tradeStart);
const tradeRoute = server.slice(tradeStart, tradeEnd);
assert(tradeRoute.includes("status(503)") && tradeRoute.includes("TRADE_RECONCILIATION_REQUIRED"), 'Coinbase trades must remain blocked until fills and ledger balances reconcile.');
assert(!tradeRoute.includes('executeCoinbaseOrder'), 'Blocked trade route must not submit a provider order.');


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

const app = read('src/App.tsx');
assert(!app.includes('mlaframboisemm@gmail.com') && !app.includes('+19057184275'), 'Profile identity must not fall back to hard-coded personal contact details.');
assert(!/1815740|05012|ROYCCAT2/.test(app), 'Dashboard must not hard-code personal bank account or routing details.');
assert(!app.includes('Synced with Stripe & Bank Direct'), 'UI must not claim unverified Stripe/bank synchronization.');
assert(!app.includes('Claim $12 of Free Educational Crypto'), 'UI must not advertise unverified financial rewards.');
assert(!app.includes("cb_kyc_level') || '3'"), 'KYC must not default to a verified level when no server/local record exists.');

for (const marker of [
  'WISE_PAYOUT_LEDGER_GUARD_REQUIRED',
  'STRIPE_PAYOUT_LEDGER_GUARD_REQUIRED',
  'BANK_SETTLEMENT_PROVIDER_REQUIRED',
  'LEGACY_SOVEREIGN_SEND_DISABLED',
  'INTERAC_PROVIDER_NOT_CONNECTED',
  'CARD_PROCESSOR_NOT_CONNECTED',
  'REWARD_PROVIDER_NOT_CONNECTED',
  'STRIPE_CANADA_BANK_DETAILS_NOT_VERIFIED',
  'WISE_ACCOUNT_PROFILE_NOT_VERIFIED',
  'PROVIDER_ADAPTER_NOT_CONNECTED'
]) {
  assert(server.includes(marker), 'Unsafe money-moving route must fail closed: ' + marker);
}
const unifiedSyncStart = server.indexOf('async function handleUnifiedSync');
const unifiedSyncEnd = server.indexOf("app.post('/api/sync/unified'", unifiedSyncStart);
const unifiedSync = server.slice(unifiedSyncStart, unifiedSyncEnd);
assert(unifiedSync.includes('READ_ONLY_OBSERVATION') && !unifiedSync.includes('PRICES') && !unifiedSync.includes('50000.00'), 'Unified sync must not synthesize or aggregate unverified balances.');
assert(unifiedSync.includes('No balances were merged') && !unifiedSync.includes('INSERT INTO transactions'), 'Unified sync must not mutate wallets or create a fake reconciliation transaction.');
assert(server.includes('READ_ONLY_COMPARISON') && !server.includes('reconciliationStatus: varianceUsd === 0'), 'Wise reconciliation endpoints must not claim a balance was reconciled without ledger mutation.');

const rebalance = read('src/components/SmartRebalanceWidget.tsx');
assert(rebalance.includes('window.confirm'), 'Batch trade submission must require explicit review and confirmation.');
assert(rebalance.includes('Review &amp; Confirm Trades'), 'Batch trade action must communicate the confirmation step.');
assert(rebalance.includes('submitted !== true'), 'Batch trade must stop when the backend does not confirm an order.');
assert(!rebalance.includes('One-Click Execution'), 'Batch trade UI must not advertise unconfirmed one-click execution.');

const gitignore = read('.gitignore');
assert(gitignore.includes('*.db') && gitignore.includes('*.enc') && gitignore.includes('*.backup'), 'Local financial database and backup artifacts must be ignored by Git.');

console.log('Production security regression checks passed.');
