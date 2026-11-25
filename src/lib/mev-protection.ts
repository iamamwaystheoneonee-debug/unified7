/**
 * MEV protection status is evidence-driven. No relay status, blocked-attack
 * counters, or rebate amounts are asserted without provider telemetry.
 */
export interface MevProtectionStatus {
  isPrivateRpcActive: boolean;
  protectedRelay: string | null;
  frontRunAttacksBlocked: number | null;
  mevRebatesCapturedUsd: number | null;
  lastShieldedTxHash?: string;
}
export function getMevProtectionStatus(): MevProtectionStatus {
  return { isPrivateRpcActive: false, protectedRelay: null, frontRunAttacksBlocked: null, mevRebatesCapturedUsd: null };
}
export function routeTransactionThroughPrivateRelay(_rawTx: string): { success: false; error: string; submitted: false } {
  return { success: false, error: 'PRIVATE_RELAY_ADAPTER_NOT_CONFIGURED', submitted: false };
}
