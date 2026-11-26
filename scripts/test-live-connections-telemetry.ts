/**
 * Connection telemetry safety test.
 * Confirms that absent authenticated provider probes do not create synthetic heartbeats.
 */
import { logLiveConnectionTelemetry, LIVE_GATEWAYS_TELEMETRY } from '../src/lib/live-connection-logger.js';

async function runLiveConnectionsTelemetryTest() {
  const result = await logLiveConnectionTelemetry();

  if (LIVE_GATEWAYS_TELEMETRY.length !== 0) {
    throw new Error('Synthetic gateway fixtures must not be presented as live telemetry.');
  }
  if (result.logged !== 0 || result.status !== 'NOT_CONFIGURED_NO_AUTHENTICATED_PROVIDER_TELEMETRY') {
    throw new Error('Telemetry logger must fail closed when authenticated provider evidence is absent.');
  }

  console.log('PASS: no synthetic gateway records or heartbeat audit rows were generated.');
  console.log('STATUS:', result.status);
}

runLiveConnectionsTelemetryTest().catch((err) => {
  console.error('Connection telemetry safety test failed:', err);
  process.exit(1);
});
