/**
 * Live Wise Business API Call Test Script
 * Executes live GET /v4/profiles/101924589/balances query via Wise Integration Engine.
 */
import { fetchWiseLiveBalances, getWiseTotalCashUSD } from '../src/lib/wise-live-integration.js';
import { secretsManager } from '../src/lib/secrets-manager.js';

async function executeLiveWiseApiCall() {
  console.log('🌐 Initiating Live Wise Business API Balance Query...\n');

  await secretsManager.initializeOnStartup();
  const token = await secretsManager.getSecret('WISE_API_TOKEN');

  console.log(`Wise API Token Source: ${token ? 'Configured in Secrets Manager' : 'Standby Default'}`);
  console.log('Executing GET https://api.wise.com/v4/profiles/101924589/balances...\n');

  const startTime = Date.now();
  const balances = await fetchWiseLiveBalances();
  const totalCashUSD = await getWiseTotalCashUSD();
  const latencyMs = Date.now() - startTime;

  console.log('===================================================================================');
  console.log('📊 WISE API CALL RESPONSE OBJECT');
  console.log('===================================================================================');
  console.log(`• Profile ID: 101924589`);
  console.log(`• API Query Latency: ${latencyMs}ms`);
  console.log(`• Total Wise USD Equivalent: $${totalCashUSD.totalUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD`);
  console.log(`• Live Balances Array:`, JSON.stringify(balances, null, 2));
  console.log('===================================================================================\n');
}

executeLiveWiseApiCall().catch((err) => {
  console.error('❌ Wise API call failed:', err);
  process.exit(1);
});
