export type UnreconciledLiveOperation = 'exchange_trade' | 'exchange_swap' | 'coinbase_trade' | 'server_key_send' | 'server_wallet_send' | 'server_settle_broadcast';

/**
 * Fail closed for legacy handlers that cannot prove authoritative settlement.
 * These routes may submit real orders or transfers but do not yet bind their
 * result to a verified provider fill/receipt and durable reconciliation record.
 */
export function rejectUnreconciledLiveExecution(operation: UnreconciledLiveOperation) {
  return (_req: any, res: any, _next: any) => {
    res.setHeader?.('Cache-Control', 'no-store');
    return res.status(503).json({
      success: false,
      error: 'LIVE_EXECUTION_RECONCILIATION_REQUIRED',
      operation,
      transactionExecuted: false,
      message: 'This operation is unavailable until provider settlement or an on-chain receipt can be verified and durably reconciled.'
    });
  };
}
