import { useEffect, useRef, useCallback } from 'react';
import { ethers } from 'ethers';
import { usePortfolioStore } from '../store/portfolio-store';

/**
 * Hook to continuously or periodically poll on-chain balances from active providers
 * (e.g. window.ethereum / EIP-1193) and pump raw balances into the centralized usePortfolioStore.
 */
export function useLivePortfolioSync(pollIntervalMs: number = 30000) {
  const syncBalances = usePortfolioStore((state) => state.syncBalances);
  const setSyncing = usePortfolioStore((state) => state.setSyncing);
  const bootFromLocalDiskCache = usePortfolioStore((state) => state.bootFromLocalDiskCache);
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // SWR Instant Local Disk Cache Hydration
  useEffect(() => {
    bootFromLocalDiskCache();
  }, [bootFromLocalDiskCache]);

  const fetchLiveBalances = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (!(window as any).ethereum) {
      syncBalances({ ETH: { amount: 0 }, USDC: { amount: 0 } });
      return;
    }

    try {
      setSyncing(true);
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      // Never silently substitute a hardcoded authority or a vault address for the
      // account currently authorized in the injected browser wallet.
      const authorizedAccounts = await provider.send('eth_accounts', []);
      const targetAddress = Array.isArray(authorizedAccounts) && authorizedAccounts.length
        ? ethers.getAddress(String(authorizedAccounts[0])) : null;
      if (!targetAddress) {
        syncBalances({ ETH: { amount: 0 }, USDC: { amount: 0 } });
        return;
      }
      if (ethers.isAddress(targetAddress)) {
        const bal = await provider.getBalance(targetAddress);
        const ethFormatted = parseFloat(ethers.formatEther(bal));

        const ERC20_ABI = [
          'function balanceOf(address account) view returns (uint256)',
          'function decimals() view returns (uint8)'
        ];

        // Only scan the verified Ethereum USDC contract here. Other tokens are
        // discovered by the server-side multi-chain inventory using configured RPCs.

        const tokenResults: Record<string, { amount: number; depositAddress: string }> = {
          ETH: { amount: ethFormatted, depositAddress: targetAddress },
          USDC: { amount: 0, depositAddress: targetAddress }
        };

        for (const token of [{ symbol: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' }]) {
          try {
            const contract = new ethers.Contract(token.address, ERC20_ABI, provider);
            const [balance, decimals] = await Promise.all([
              contract.balanceOf(targetAddress),
              contract.decimals()
            ]);
            tokenResults[token.symbol] = {
              amount: parseFloat(ethers.formatUnits(balance, decimals)),
              depositAddress: targetAddress
            };
          } catch (e) {
            // Silently skip if token contract check fails
          }
        }

        // Sync into unified store
        syncBalances(tokenResults);
      }
    } catch (err) {
      // Do not leave an old account balance displayed as currently spendable.
      syncBalances({ ETH: { amount: 0 }, USDC: { amount: 0 } });
      console.warn('Live browser-wallet balance refresh failed; spendable display cleared:', err);
    } finally {
      setSyncing(false);
    }
  }, [setSyncing, syncBalances]);

  useEffect(() => {
    fetchLiveBalances();

    timerRef.current = setInterval(fetchLiveBalances, pollIntervalMs);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [fetchLiveBalances, pollIntervalMs]);

  return {
    refetchNow: fetchLiveBalances
  };
}
