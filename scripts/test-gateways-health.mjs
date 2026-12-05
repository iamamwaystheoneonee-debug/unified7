import { checkAllNonStripeGateways } from '../server/non-stripe-gateways-health.ts';

async function run() {
  console.log('[AUDIT] Listing non-Stripe provider health evidence; unknown does not mean connected.');
  const health = await checkAllNonStripeGateways();
  console.log(` - Total gateways audited: ${health.length}`);
  for (const h of health) {
    console.log(`   * [${h.category}] ${h.gateway}: ${h.status} [${h.evidence}; authenticated=${h.authenticated}]`);
  }
  const unknown = health.filter(h => h.status === 'unknown').length;
  console.log(`[AUDIT COMPLETE] ${unknown} provider(s) remain unverified; no account connectivity is inferred.`);
}

run().catch((err) => {
  console.error('[FAILED] Gateway health test error:', err);
  process.exit(1);
});
