export type UnreconciledLiveOperation = 'exchange_trade' | 'exchange_swap' | 'coinbase_trade' | 'server_key_send' | 'server_wallet_send' | 'server_settle_broadcast' | 'bank_withdrawal' | 'bank_account_link' | 'bank_deposit' | 'card_pos';

const REQUIREMENTS: Record<UnreconciledLiveOperation, string> = {
  exchange_trade: 'A live quote, provider fill, and reconciled asset balances are required.',
  exchange_swap: 'A live quote, slippage bounds, provider fill, and reconciled asset balances are required.',
  coinbase_trade: 'An authenticated Coinbase order and reconciled fill record are required.',
  server_key_send: 'A signer-bound intent and verified on-chain receipt are required.',
  server_wallet_send: 'A signer-bound intent and verified on-chain receipt are required.',
  server_settle_broadcast: 'An authenticated settlement record and verified on-chain receipt are required.',
  bank_withdrawal: 'An authenticated bank payout adapter and provider settlement record are required.',
  bank_account_link: 'A configured bank authorization provider and owner-bound account record are required.',
  bank_deposit: 'A configured bank or payment provider and verified settlement record are required.',
  card_pos: 'An authenticated card processor authorization and settlement record are required.'
};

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
      message: REQUIREMENTS[operation]
    });
  };
}
