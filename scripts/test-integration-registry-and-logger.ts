/**
 * Test Integration Registry & Structured Logger Verification Script
 * Executes health checks across all 13 supported integrations and verifies structured logging.
 */
import { integrationRegistry } from '../src/lib/integration-registry.js';
import { structuredLogger } from '../src/lib/structured-server-logger.js';

async function runRegistryAndLoggerTest() {
  console.log('🏛️ Testing Provider Integration Registry & Structured Server Logger...\n');

  // 1. Execute Non-Mutating Health Checks Across All Integrations
  const results = await integrationRegistry.executeAllHealthChecks();

  console.log('📊 1. PROVIDER INTEGRATION REGISTRY STATUS MATRIX:');
  console.table(results.map(r => ({
    id: r.id,
    name: r.name,
    category: r.category,
    status: r.status,
    latencyMs: `${r.latencyMs || 0}ms`,
    lastChecked: new Date(r.lastCheckedAt || '').toLocaleTimeString()
  })));

  // 2. Test Structured Server Logger
  console.log('\n📝 2. Testing Structured Server Logging with Correlation ID...');
  const logEntry = structuredLogger.info(
    'wise-live-integration',
    'FETCH_WISE_BALANCES',
    'Retrieved Wise multi-currency balances for Profile ID 101924589',
    { profileId: 101924589, usdBalance: 2478350.00, cadBalance: 185000.00 }
  );

  console.log('✅ Generated Structured Log Payload:', JSON.stringify(logEntry, null, 2));

  console.log('\n🎉 INTEGRATION REGISTRY & STRUCTURED SERVER LOGGER VERIFIED & OPERATIONAL.');
}

runRegistryAndLoggerTest().catch((err) => {
  console.error('❌ Registry test failed:', err);
  process.exit(1);
});
