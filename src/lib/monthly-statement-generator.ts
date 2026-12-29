export interface MonthlyStatementData {
  accountHolder: string;
  email: string;
  accountNumber: string;
  transitNumber: string;
  institutionNumber: string;
  periodStart: string;
  periodEnd: string;
  openingBalanceCad: number;
  totalDepositsCad: number;
  totalWithdrawalsCad: number;
  closingBalanceCad: number;
  transactions: Array<{
    date: string;
    description: string;
    reference: string;
    amountCad: number;
    type: 'CREDIT' | 'DEBIT';
  }>;
}

/** Local fixture data cannot be presented as a bank-issued account statement. */
export function generateMonthlyBankStatementPdf(_data: MonthlyStatementData): string {
  throw new Error('BANK_STATEMENT_PROVIDER_NOT_CONNECTED');
}
