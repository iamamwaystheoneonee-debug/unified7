import { useCallback, useState } from 'react';
import { ethers } from 'ethers';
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
  const dispatchOptimisticBridge = usePortfolioStore((state) => state.dispatchOptimisticBridge);

  /**
   * Pipeline 1: Native EIP-1193 Standard EVM Asset Transfers
   */
  const executeStandardTransfer = useCallback(async (params: StandardTransferParams) => {
    if (typeof window === 'undefined' || !(window as any).ethereum) {
      throw new Error("No EIP-1193 Web3 provider interface detected.");
    }
    
    setIsProcessing(true);
    try {
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      const signer = await provider.getSigner();
      if (!ethers.isAddress(params.toAddress)) throw new Error('INVALID_RECIPIENT_ADDRESS');
      const value = ethers.parseEther(params.amountEth);
      if (value <= 0n) throw new Error('TRANSFER_AMOUNT_MUST_BE_POSITIVE');

      // Re-read the actual signer balance and fee immediately before signing.
      // The dashboard balance is informational and may have changed since its last poll.
      const signerAddress = ethers.getAddress(await signer.getAddress());
      const [liveBalance, feeData, gasLimit] = await Promise.all([
        provider.getBalance(signerAddress),
        provider.getFeeData(),
        signer.estimateGas({ to: params.toAddress, value })
      ]);
      const maxFeePerGas = feeData.maxFeePerGas ?? feeData.gasPrice;
      if (maxFeePerGas === null || maxFeePerGas <= 0n) throw new Error('NETWORK_FEE_DATA_UNAVAILABLE');
      const estimatedFee = gasLimit * maxFeePerGas;
      if (liveBalance < value + estimatedFee) {
        throw new Error('INSUFFICIENT_FUNDS_FOR_TRANSFER_AND_ESTIMATED_GAS');
      }

      // Submit only after the live chain balance covers amount plus estimated gas.
      const txResponse = await signer.sendTransaction({
        to: params.toAddress,
        value,
        gasLimit
      });

      setActiveTxHash(txResponse.hash);

      // Require an explicit successful receipt before refreshing portfolio state.
      const receipt = await txResponse.wait(1);
      if (!receipt || receipt.status !== 1) throw new Error('TRANSFER_CONFIRMATION_FAILED');

      // Trigger instant app-wide data refresh to reflect new balances
      await refetchBalancesNow();
      return txResponse.hash;
    } catch (error) {
      console.error("Standard asset transfer execution halted:", error);
      throw error;
    } finally {
      setIsProcessing(false);
      setActiveTxHash(null);
    }
  }, [refetchBalancesNow]);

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
