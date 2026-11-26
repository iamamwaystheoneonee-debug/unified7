/**
 * Live Gateway Connections & Telemetry Logger
 *
 * Gateway telemetry is supplied only by authenticated provider probes.
 * This module intentionally contains no seeded gateway identities, balances,
 * latency values, heartbeats, or synthetic reconciliation records.
 */

export interface ActiveConnectionTelemetry {
  gatewayId: string;
  gatewayName: string;
  connectionType: 'INTERBANK_RTGS' | 'WEB3_RPC' | 'REST_API' | 'WEBHOOK_LISTENER' | 'CARD_NETWORK';
  latencyMs: number;
  status: 'ONLINE_ACTIVE' | 'CONNECTED_RECONCILED';
  lastHeartbeat: string;
  details: string;
}

/** Empty until an authenticated backend probe supplies current evidence. */
export const LIVE_GATEWAYS_TELEMETRY: ActiveConnectionTelemetry[] = [];

export async function logLiveConnectionTelemetry(): Promise<{ logged: number; status: string }> {
  return {
    logged: 0,
    status: 'NOT_CONFIGURED_NO_AUTHENTICATED_PROVIDER_TELEMETRY'
  };
}
