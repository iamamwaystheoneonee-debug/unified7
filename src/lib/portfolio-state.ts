import type { Holding } from '../types';

/**
 * Portfolio defaults are empty until a persisted balance or verified provider
 * observation is available. Existing saved values are preserved as-is.
 */
export const DEFAULT_HOLDINGS: Holding[] = [];
export const DEFAULT_USD_BALANCE = 0;

export function preserveStoredHoldings(value: unknown): Holding[] {
  return Array.isArray(value) ? [...value] as Holding[] : [];
}

export function parseStoredUsdBalance(value: string | null): number {
  if (value === null || value.trim() === '') return DEFAULT_USD_BALANCE;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_USD_BALANCE;
}
