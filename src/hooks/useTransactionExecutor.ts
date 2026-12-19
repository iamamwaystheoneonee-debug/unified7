import { useCallback, useState } from 'react';
import { usePortfolioStore } from '../store/portfolio-store';

export interface StandardTransferParams {
  toAddress: string;
  amountEth: string;
}

export interface WormholeBridgeParams {
  sourceNetwork: string;
  targetNetwork: string;
  symbol: string;
  amount: number | string;
}

export function useTransactionExecutor(refetchBalancesNow: () => Promise<void>) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTxHash, setActiveTxHash] = useState<string | null>(null);

  const trackBridge = usePortfolioStore((state) => state.trackBridgeTransaction);
  const updateBridgeStatus = usePortfolioStore((state) => state.updateBridgeTransactionStatus);

  /**
   * Pipeline 1: Native EIP-1193 Standard EVM Asset Transfers
   */
  const executeStandardTransfer = useCallback(async (_params: StandardTransferParams) => {
    throw new Error('U7 wallet transfers are available only through the local Termux environment.');
  }, []);

  /**
   * Pipeline 2: Interoperable Wormhole L2 Cross-Chain Bridges
   */
  const executeCrossChainBridge = useCallback(async (params: WormholeBridgeParams) => {
    throw new Error("Wormhole cross-chain bridge provider is not yet configured for live production execution. Simulated bridging is disabled.");
  }, []);

  return {
    executeStandardTransfer,
    executeCrossChainBridge,
    isProcessing,
    activeTxHash
  };
}
