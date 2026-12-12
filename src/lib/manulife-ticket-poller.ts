/**
 * Read-only status placeholder for Manulife wire settlement.
 * A ticket is not considered cleared without authenticated evidence from a configured bank adapter.
 */
export interface ManulifeTicketStatus {
  status: 'NOT_CONFIGURED';
  verified: false;
  reason: 'BANK_SETTLEMENT_ADAPTER_NOT_CONNECTED';
  lastCheckedAt: string;
}

class ManulifeTicketStatusReader {
  public getTicketStatus(): ManulifeTicketStatus {
    return {
      status: 'NOT_CONFIGURED',
      verified: false,
      reason: 'BANK_SETTLEMENT_ADAPTER_NOT_CONNECTED',
      lastCheckedAt: new Date().toISOString()
    };
  }
}

export const manulifeTicketPoller = new ManulifeTicketStatusReader();
