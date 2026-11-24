/**
 * Manulife ticket status adapter boundary.
 *
 * This application has no authenticated Manulife ticket-status API or signed
 * bank-originated callback configured. Local audit records are not bank proof.
 */
export interface ManulifeTicketStatus {
  ticketNumber: string;
  status: 'UNVERIFIED';
  source: 'NO_BANK_PROVIDER_CONFIRMATION';
  lastCheckedAt: string;
}

class ManulifeTicketPollerEngine {
  private readonly ticketNumber = '77064986';

  public getTicketStatus(): ManulifeTicketStatus {
    return {
      ticketNumber: this.ticketNumber,
      status: 'UNVERIFIED',
      source: 'NO_BANK_PROVIDER_CONFIRMATION',
      lastCheckedAt: new Date().toISOString()
    };
  }
}

export const manulifeTicketPoller = new ManulifeTicketPollerEngine();
