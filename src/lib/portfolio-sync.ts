/**
 * Unified Portfolio & Multi-Asset State Synchronization Engine
 * Implements a single source of truth for all on-chain balances,
 * derived fiat valuations, active addresses, and aggregated total net worth.
 */

export interface AssetBalance {
  symbol: string;           // e.g. 'ETH', 'BTC', 'USDC', 'SOL'
  name: string;             // e.g. 'Ethereum', 'Bitcoin'
  decimals: number;         // e.g. 18 for ETH, 8 for BTC, 6 for USDC
  balanceRaw: string;       // Stringified BigInt/raw amount to avoid precision loss
  balanceFormatted: string; // Human-readable token amount (e.g. '1.4520')
  valuationAvailable: boolean; // False when no valid provider quote exists
  priceUsd: number;         // Oracle spot price in USD
  fiatValue: number;        // Derived: parseFloat(balanceFormatted) * priceUsd
  change24h: number;        // 24h percentage change
  network: string;          // e.g. 'Ethereum', 'Bitcoin', 'Solana'
  depositAddress?: string;  // Primary mapped address
}

export interface PortfolioState {
  activeAddresses: {
    connectedWallet?: string | null;  // Active EIP-1193 browser extension address
    selectedVault?: string | null;     // Decrypted / active local vault address
    monitoredAddresses: string[];      // Additional tracked addresses
  };
  balances: Record<string, AssetBalance>;
  totalNetWorthFiat: number;           // Calculated EXACTLY ONCE here
  valuationComplete: boolean; // False if any observed holding lacks a valid quote
  lastSyncedTimestamp: number;
}

export interface OracleMeta {
  priceUsd: number;
  change24h: number;
  name: string;
  decimals: number;
  network: string;
}

// Asset metadata only. Price and change values remain zero until observed from a provider.
export const DEFAULT_ORACLE_PRICES: Record<string, OracleMeta> = {
  BTC: { name: 'Bitcoin', priceUsd: 0, change24h: 0, decimals: 8, network: 'Bitcoin' },
  ETH: { name: 'Ethereum', priceUsd: 0, change24h: 0, decimals: 18, network: 'Ethereum' },
  SOL: { name: 'Solana', priceUsd: 0, change24h: 0, decimals: 9, network: 'Solana' },
  USDC: { name: 'USD Coin', priceUsd: 0, change24h: 0, decimals: 6, network: 'Ethereum / Base' },
  USDF: { name: 'Falcon USD', priceUsd: 0, change24h: 0, decimals: 18, network: 'Ethereum' },
  XAUT: { name: 'Tether Gold', priceUsd: 0, change24h: 0, decimals: 6, network: 'Ethereum' },
  LEO: { name: 'UNUS SED LEO', priceUsd: 0, change24h: 0, decimals: 18, network: 'Ethereum' },
  POL: { name: 'Polygon', priceUsd: 0, change24h: 0, decimals: 18, network: 'Polygon' },
  WISE_CAD: { name: 'Wise CAD Balance', priceUsd: 0, change24h: 0, decimals: 2, network: 'Wise Payout' },
  WISE_USD: { name: 'Wise USD Cash', priceUsd: 0, change24h: 0, decimals: 2, network: 'Wise Banking' },
};

/**
 * Derives the unified PortfolioState by computing each asset balance and summing
 * totalNetWorthFiat in one deterministic pass.
 */
export function computeUnifiedPortfolioState(
  rawHoldings: Record<string, { amount: number | string; depositAddress?: string }>,
  activeAddresses: {
    connectedWallet?: string | null;
    selectedVault?: string | null;
    monitoredAddresses?: string[];
  },
  customPrices?: Record<string, number>
): PortfolioState {
  const balances: Record<string, AssetBalance> = {};
  let totalNetWorthFiat = 0;
  let valuationComplete = true;

  for (const [symbol, holding] of Object.entries(rawHoldings)) {
    const meta: OracleMeta = DEFAULT_ORACLE_PRICES[symbol] || {
      name: symbol,
      priceUsd: 0,
      change24h: 0.0,
      decimals: 18,
      network: 'EVM'
    };

    const priceUsd = customPrices && customPrices[symbol] !== undefined 
      ? customPrices[symbol] 
      : meta.priceUsd;

    const rawAmount = holding?.amount;
    const amountText = typeof rawAmount === 'number' && Number.isFinite(rawAmount)
      ? String(rawAmount) : typeof rawAmount === 'string' ? rawAmount : '';
    const match = /^(\d+)(?:\.(\d+))?$/.exec(amountText);
    const decimals = meta.decimals;
    if (!match || (match[2]?.length ?? 0) > decimals) {
      throw new Error('Invalid portfolio holding amount');
    }
    const safeRawStr = BigInt(match[1] + (match[2] || '').padEnd(decimals, '0')).toString();
    const amountNum = Number(amountText);
    if (!Number.isFinite(amountNum)) throw new Error('Portfolio amount out of range');
    const valuationAvailable = typeof priceUsd === 'number' && Number.isFinite(priceUsd) && priceUsd > 0;
    const safePrice = valuationAvailable ? priceUsd : 0;
    const fiatVal = amountNum * safePrice;
    if (!Number.isFinite(fiatVal) || !Number.isFinite(totalNetWorthFiat + fiatVal)) {
      throw new Error('Portfolio valuation out of range');
    }
    valuationComplete = valuationComplete && valuationAvailable;

    balances[symbol] = {
      symbol,
      name: meta.name || symbol,
      decimals: meta.decimals || 18,
      balanceRaw: safeRawStr,
      balanceFormatted: amountText,
      valuationAvailable,
      priceUsd: safePrice,
      fiatValue: Number.isFinite(fiatVal) ? fiatVal : 0,
      change24h: meta.change24h || 0,
      network: meta.network || 'EVM',
      depositAddress: holding?.depositAddress
    };

    totalNetWorthFiat += fiatVal;
  }

  return {
    activeAddresses: {
      connectedWallet: activeAddresses.connectedWallet || null,
      selectedVault: activeAddresses.selectedVault || null,
      monitoredAddresses: activeAddresses.monitoredAddresses || []
    },
    balances,
    totalNetWorthFiat,
    valuationComplete,
    lastSyncedTimestamp: Date.now()
  };
}
