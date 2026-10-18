import { useState } from 'react';
import { generateMonthlyBankStatementPdf, MonthlyStatementData } from '../lib/monthly-statement-generator.js';

export function useMonthlyStatement() {
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const downloadStatementPdf = async (periodMonthYear: string = 'October 2026') => {
    setIsGenerating(true);
    setError(null);

    try {
      const statementData: MonthlyStatementData = {
        accountHolder: 'MARCEL WILLIAM JOEY LAFRAMBOISE',
        email: 'mlaframboisemm@gmail.com',
        accountNumber: '1815740',
        transitNumber: '05012',
        institutionNumber: '540',
        periodStart: 'October 1, 2026',
        periodEnd: 'October 16, 2026',
        openingBalanceCad: 302583811.05,
        totalDepositsCad: 5500000.00,
        totalWithdrawalsCad: 5000000.00,
        closingBalanceCad: 303083811.05,
        transactions: [
          {
            date: '2026-10-14',
            description: 'Payments Canada Lynx RTGS Wire Disbursal',
            reference: 'CA20261014LYNX9920182701',
            amountCad: 5000000.00,
            type: 'CREDIT'
          },
          {
            date: '2026-10-06',
            description: 'Payments Canada Lynx RTGS Wire Disbursal',
            reference: 'CA20261006LYNX9207625601',
            amountCad: 500000.00,
            type: 'CREDIT'
          }
        ]
      };

      const dataUri = generateMonthlyBankStatementPdf(statementData);
      const link = document.createElement('a');
      link.href = dataUri;
      link.download = `Sovereign_Bank_Statement_${statementData.accountNumber}_${periodMonthYear.replace(/\s+/g, '_')}.pdf`;
      link.click();
    } catch (err: any) {
      setError(err?.message || 'Statement generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  return { downloadStatementPdf, isGenerating, error };
}
