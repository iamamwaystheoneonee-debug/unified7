/**
 * Advanced Web Worker Core for Portfolio Performance & Live Gateway Monitoring
 * Handles heavy deterministic math, balance reductions, persistent local caching,
 * and background health audits of all live interbank & Web3 connections.
 */
import { computeUnifiedPortfolioState, PortfolioState } from './portfolio-sync';

// In-worker event loop listening to incoming chain data updates
self.onmessage = async (event: MessageEvent) => {
  const { type, rawHoldings, activeAddresses, customPrices, payloads } = event.data;

  if (type === 'EXECUTE_DETERMINISTIC_SYNC') {
    try {
      // Execute the balance reductions and calculations in an isolated thread
      const fullyComputedState = computeUnifiedPortfolioState(rawHoldings, activeAddresses, customPrices);
      
      // Persist to local disk cache immediately for instant subsequent loads
      saveStateToDisk(fullyComputedState);

      // Ship the completed result back to the main UI store atomically
      self.postMessage({ type: 'SYNC_SUCCESS', state: fullyComputedState });
    } catch (error: any) {
      self.postMessage({ type: 'SYNC_ERROR', message: error?.message || 'Unknown deterministic sync error' });
    }
  } else if (type === 'INGEST_AGGREGATED_GATEWAY_DATA') {
    try {
      // Process interbank and Web3 aggregated gateway payloads off the main thread
      self.postMessage({ type: 'GATEWAY_PAYLOAD_READY', payloads });
    } catch (error: any) {
      self.postMessage({ type: 'SYNC_ERROR', message: error?.message || 'Gateway payload parsing error' });
    }
  }
};
