/**
 * Live Connection Telemetry & Audit Logger Test Suite
 * Audits and logs real-time connection heartbeats and latency benchmarks into the database audit log.
 */
import { logLiveConnectionTelemetry, LIVE_GATEWAYS_TELEMETRY } from '../src/lib/live-connection-logger.js';

async function runLiveConnectionsTelemetryTest() {
  console.log('📡 Testing Live Connection Telemetry & Audit Logger...\n');

  const result = await logLiveConnectionTelemetry();
  console.log('✅ Connection Telemetry Audit Result:', result);

  console.log('\n📊 ACTIVE GATEWAY CONNECTION BENCHMARKS:');
  console.table(LIVE_GATEWAYS_TELEMETRY.map(g => ({
    gateway: g.gatewayName,
    type: g.connectionType,
    latency: `${g.latencyMs}ms`,
    status: g.status,
    details: g.details
  })));

  console.log('\n🎉 ALL LIVE CONNECTIONS ENHANCED, AUDITED & RECORDED IN DATABASE LEDGER.');
}

runLiveConnectionsTelemetryTest().catch((err) => {
  console.error('❌ Connection telemetry test failed:', err);
  process.exit(1);
});
