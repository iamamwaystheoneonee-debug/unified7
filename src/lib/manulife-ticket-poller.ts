/**
 * Manulife ticket status adapter boundary.
 *
 * No authenticated Manulife API or signed webhook is configured in this module.
 * Local audit records are not evidence of bank-side receipt or settlement.
 */
export interface ManulifeTicketStatus {
  status: 'UNAVAILABLE';
  authenticated: false;
  settlementVerified: false;
  evidence: 'NO_AUTHENTICATED_BANK_RESPONSE';
}

class ManulifeTicketPollerEngine {
  public getTicketStatus(): ManulifeTicketStatus {
    return {
      status: 'UNAVAILABLE',
      authenticated: false,
      settlementVerified: false,
      evidence: 'NO_AUTHENTICATED_BANK_RESPONSE'
    };
  }
}

export const manulifeTicketPoller = new ManulifeTicketPollerEngine();
