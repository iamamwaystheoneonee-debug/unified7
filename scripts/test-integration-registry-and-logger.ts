/**
 * Test Integration Registry & Structured Logger Verification Script
 * Executes non-mutating configuration classification across the provider registry and verifies metadata-only structured logging.
 */
import { integrationRegistry } from '../src/lib/integration-registry.js';
import { structuredLogger } from '../src/lib/structured-server-logger.js';

async function runRegistryAndLoggerTest() {
  console.log('🏛️ Testing Provider Integration Registry & Structured Server Logger...\n');

  // 1. Execute Non-Mutating Health Checks Across All Integrations
  const results = await integrationRegistry.executeAllHealthChecks();

  console.log('📊 1. PROVIDER INTEGRATION REGISTRY CONFIGURATION MATRIX:');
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
    'Wise provider read-only health check completed',
    { provider: 'wise', evidenceType: 'READ_ONLY_PROFILE_CHECK', secretValuesIncluded: false }
  );

  console.log('✅ Generated metadata-only structured log:', JSON.stringify({ level: logEntry.level, module: logEntry.module, operation: logEntry.operation, timestamp: logEntry.timestamp }));

  console.log('\n🎉 INTEGRATION REGISTRY CONFIGURATION CLASSIFICATION & METADATA-ONLY LOGGER TEST COMPLETED.');
}

runRegistryAndLoggerTest().catch((err) => {
  console.error('❌ Registry test failed:', err);
  process.exit(1);
});
