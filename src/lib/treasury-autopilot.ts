/**
 * Treasury Auto-Pilot & Smart Sweep Rules Engine
 * Evaluates automated zero-touch sweep rules for liquid balances, cashouts,
 * and validator yield staking.
 */
import { db } from '../db/ledger.js';
import crypto from 'crypto';

export interface AutopilotRule {
  id: string;
  name: string;
  assetSymbol: string;
  condition: 'GREATER_THAN' | 'LESS_THAN';
  thresholdAmount: number;
  action: 'CASHOUT_TO_MANULIFE' | 'STAKE_KILN_YIELD' | 'SWAP_TO_USDC';
  actionPercentage: number;
  isEnabled: boolean;
  lastExecutedAt?: string;
}

export const DEFAULT_AUTOPILOT_RULES: AutopilotRule[] = [
  {
    id: 'rule_manulife_sweep_01',
    name: 'Auto-Cashout USDC Surplus to Manulife Bank (*5740)',
    assetSymbol: 'USDC',
    condition: 'GREATER_THAN',
    thresholdAmount: 10000,
    action: 'CASHOUT_TO_MANULIFE',
    actionPercentage: 50,
    isEnabled: true
  },
  {
    id: 'rule_kiln_stake_02',
    name: 'Auto-Stake ETH Surplus into Kiln Validator (5.65% APY)',
    assetSymbol: 'ETH',
    condition: 'GREATER_THAN',
    thresholdAmount: 5.0,
    action: 'STAKE_KILN_YIELD',
    actionPercentage: 50,
    isEnabled: true
  }
];

export async function evaluateTreasuryAutopilotRules(userId: string): Promise<{ executed: number; log: string[] }> {
  const log: string[] = [];
  let executedCount = 0;

  for (const rule of DEFAULT_AUTOPILOT_RULES) {
    if (!rule.isEnabled) continue;

    const wallets = db.execute('SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?', [userId, rule.assetSymbol]) as any[];
    const currentBal = wallets.length > 0 ? Number(wallets[0].balance || 0) : 0;

    if (rule.condition === 'GREATER_THAN' && currentBal > rule.thresholdAmount) {
      const surplus = currentBal - rule.thresholdAmount;
      const sweepAmount = (surplus * rule.actionPercentage) / 100;

      if (sweepAmount > 0) {
        if (rule.action === 'CASHOUT_TO_MANULIFE') {
          const cadAmount = sweepAmount * 1.3622;
          const newBal = currentBal - sweepAmount;
          db.execute('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?', [newBal, userId, rule.assetSymbol]);

          const txId = `autopilot_swd_${crypto.randomUUID()}`;
          db.execute(
            'INSERT INTO transactions (id, user_id, type, asset_symbol, amount, fiat_amount, timestamp, details, hash, status, ledger_debit, ledger_credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
              txId,
              userId,
              'WITHDRAWAL',
              rule.assetSymbol,
              sweepAmount,
              sweepAmount,
              Date.now(),
              `Auto-Pilot Sweep: Cashed out $${sweepAmount.toFixed(2)} ${rule.assetSymbol} ($${cadAmount.toFixed(2)} CAD) → Manulife Bank (*5740)`,
              txId,
              'completed',
              rule.assetSymbol,
              'manulife_bank_05012_540'
            ]
          );

          log.push(`[AUTOPILOT] Rule "${rule.name}" triggered: Cashed out $${sweepAmount.toFixed(2)} ${rule.assetSymbol} to Manulife Bank (*5740).`);
          executedCount++;
        } else if (rule.action === 'STAKE_KILN_YIELD') {
          const newBal = currentBal - sweepAmount;
          db.execute('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?', [newBal, userId, rule.assetSymbol]);

          const txId = `autopilot_stake_${crypto.randomUUID()}`;
          db.execute(
            'INSERT INTO transactions (id, user_id, type, asset_symbol, amount, fiat_amount, timestamp, details, hash, status, ledger_debit, ledger_credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
              txId,
              userId,
              'EARN',
              rule.assetSymbol,
              sweepAmount,
              sweepAmount * 3450.0,
              Date.now(),
              `Auto-Pilot Staking: Staked ${sweepAmount.toFixed(4)} ${rule.assetSymbol} into Kiln Validator Node`,
              txId,
              'completed',
              rule.assetSymbol,
              'Kiln Staking Node'
            ]
          );

          log.push(`[AUTOPILOT] Rule "${rule.name}" triggered: Staked ${sweepAmount.toFixed(4)} ${rule.assetSymbol} into Kiln Yield Vault.`);
          executedCount++;
        }
      }
    }
  }

  return { executed: executedCount, log };
}
