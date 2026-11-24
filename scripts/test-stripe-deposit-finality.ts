import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync('server.ts', 'utf8');

function section(start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

const postDeposit = section('async function postVerifiedStripeDeposit', 'async function finalizeStripeCheckoutSession');
const checkout = section('async function finalizeStripeCheckoutSession', 'async function finalizeStripePaymentIntent');
const paymentIntent = section('async function finalizeStripePaymentIntent', 'const CANADIAN_BANK_PORTAL_URLS');
const webhook = section('async function handleStripeWebhookRequest', '// Mount Stripe webhook handlers');
const checkoutCreate = section("app.post('/api/stripe/create-checkout-session'", "app.post('/api/stripe/finalize-session'");
const paymentIntentCreate = section("app.post('/api/stripe/create-payment-intent'", '// Stripe Payment Element Confirmation Finalizer');


assert.match(postDeposit, /db\.beginTransaction\(\)/, 'Stripe wallet and transaction writes must run in a DB transaction.');
assert.match(postDeposit, /UPDATE wallets SET balance = \? WHERE id = \?/, 'Stripe deposit must persist the existing wallet balance.');
assert.match(postDeposit, /INSERT INTO transactions/, 'Stripe deposit must persist a transaction record.');
assert.match(postDeposit, /Exactly one pre-provisioned USD wallet/, 'Stripe must not invent a wallet when none exists.');
assert.match(postDeposit, /STRIPE_REFERENCE_CONFLICT/, 'Provider reference collisions must fail closed.');
assert.match(checkout, /payment_status !== 'paid'/, 'Checkout must require a paid session.');
assert.match(checkout, /status !== 'complete'/, 'Checkout must require a complete session.');
assert.match(checkout, /sessionJson\.amount_total/, 'Checkout amount must come from Stripe actual amount_total.');
assert.match(checkoutCreate, /DEFAULT_USD_CAD_RATE/, 'Checkout FX must be server-controlled.');
assert.doesNotMatch(checkoutCreate, /const \\{[^}]*fxRate[^}]*\\} = req\\.body/, 'Checkout must not accept a client-supplied FX rate.');
assert.match(checkoutCreate, /PUBLIC_APP_URL/, 'Checkout redirect origin must come from server configuration.');
assert.match(paymentIntentCreate, /UNSUPPORTED_DEPOSIT_CURRENCY/, 'PaymentIntent deposits must enforce CAD.');
assert.match(paymentIntentCreate, /DEFAULT_USD_CAD_RATE/, 'PaymentIntent FX must be server-controlled.');

assert.match(paymentIntent, /status !== 'succeeded'/, 'PaymentIntent processing must not be treated as final.');
assert.match(paymentIntent, /paymentIntentJson\.amount_received/, 'PaymentIntent amount must come from Stripe amount_received.');
assert.doesNotMatch(paymentIntent, /Math\.max\(1,/, 'PaymentIntent finalizer must not invent a fallback amount.');
assert.match(webhook, /finalizeStripePaymentIntent\(/, 'Verified PaymentIntent webhook must use the reconciler.');
assert.match(webhook, /return res\.status\(500\)\.json\(/, 'Failed webhook reconciliation must return non-2xx for provider retry.');

const ledgerWriter = section('async function recordLedgerEntry', "app.get('/api/coinbase/config'");
assert.match(ledgerWriter, /AUDIT_LEDGER_READ_FAILED/, 'Unreadable encrypted audit history must fail closed.');
assert.doesNotMatch(ledgerWriter, /Failed to parse ledger on record, resetting/, 'Audit writer must never reset unreadable history.');

console.log('Stripe deposit finality structural regression checks passed.');
