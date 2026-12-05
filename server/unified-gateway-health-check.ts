/**
 * Unified Gateway Comprehensive Health & Integration Verification Script
 * For mlaframboisemm-dotcom/unified
 */

import { checkAllNonStripeGateways } from './non-stripe-gateways-health.js';
import { getMaintenanceStatus } from './maintenance-admin.js';
import { getBitcoinRpcConfig } from './bitcoin-rpc-client.js';

export async function runUnifiedGatewayHealthAudit() {
  console.log('=== UNIFIED GATEWAY COMPREHENSIVE HEALTH AUDIT ===');
  
  const maintenance = getMaintenanceStatus();
  console.log(`[MAINTENANCE MODE] Enabled: ${maintenance.enabled} | Reason: ${maintenance.reason}`);

  const gateways = await checkAllNonStripeGateways();
  const unverifiedGateways = gateways.filter(g => g.status === 'unknown');
  const statusFeedChecks = gateways.filter(g => g.evidence === 'PUBLIC_STATUS_FEED');
  console.log(`[GATEWAYS AUDIT] ${gateways.length} non-Stripe rails listed; ${statusFeedChecks.length} public status-feed check(s), ${unverifiedGateways.length} account/provider check(s) unverified:`);
  for (const g of gateways) {
    console.log(` - [${g.category}] ${g.gateway} -> ${g.status} [${g.evidence}; authenticated=${g.authenticated}]`);
  }

  const btcConfig = getBitcoinRpcConfig();
  const btcCredentialsPresent = Boolean(btcConfig.rpcUser && btcConfig.rpcPassword);
  console.log(`[BLOCKCHAIN] Bitcoin Core RPC credentials present: ${btcCredentialsPresent ? 'yes' : 'no'} (connection not tested; endpoint and username withheld)`);

  console.log(unverifiedGateways.length
    ? '=== AUDIT COMPLETE: PROVIDER VERIFICATION INCOMPLETE ==='
    : '=== AUDIT COMPLETE: ALL REPORTED CHECKS HAVE EVIDENCE ===');
  return {
    maintenance,
    gatewaysCount: gateways.length,
    gatewaysUnverifiedCount: unverifiedGateways.length,
    statusFeedChecksCount: statusFeedChecks.length,
    bitcoinRpcCredentialsPresent: btcCredentialsPresent,
    bitcoinRpcConnection: 'NOT_TESTED',
  };
}
