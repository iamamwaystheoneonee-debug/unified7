import { useState } from 'react';

export function useMonthlyStatement() {
  const [error, setError] = useState<string | null>(null);

  const downloadStatementPdf = async (_periodMonthYear = '') => {
    setError('A bank-issued statement is unavailable because no authenticated bank statement provider is connected.');
  };

  return { downloadStatementPdf, isGenerating: false, error };
}
