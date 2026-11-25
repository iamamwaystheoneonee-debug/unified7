import React from 'react';
import { Transaction } from '../types';

interface PortfolioHistoryProps {
  transactions: Transaction[];
  currentNetWorth: number;
}

export const PortfolioHistory: React.FC<PortfolioHistoryProps> = ({ transactions }) => {
  const hasHistoricalSnapshots = transactions.some((tx: any) =>
    Array.isArray(tx?.portfolioSnapshots) || Number.isFinite(Number(tx?.portfolioValueSnapshot))
  );

  return (
    <div className="h-64 w-full flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950/30 p-6">
      <div className="max-w-md text-center">
        <p className="text-sm font-semibold text-slate-200">Historical portfolio snapshots</p>
        <p className="mt-2 text-xs text-slate-400">
          {hasHistoricalSnapshots
            ? 'Verified snapshot records are available in the transaction history. A time-series chart is not yet connected to the authoritative snapshot store.'
            : 'No authoritative historical portfolio snapshots are available. A historical net-worth curve will not be generated from random estimates.'}
        </p>
      </div>
    </div>
  );
};
