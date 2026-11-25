/**
 * Fiat clearing adapter boundary.
 * Provider transactions and card authorizations must be returned by real,
 * authenticated provider adapters and reconciled from their source records.
 * This class intentionally owns no synthetic balances or local settlement state.
 */
export interface PayoutRequest {
  gateway: 'STRIPE' | 'WISE';
  amount: number;
  currency: string;
  destinationBankAccountId: string;
}
export interface CardAuthorization {
  cardToken: string;
  requestedAmount: number;
  merchantCategory: string;
  currency: string;
}
export class FiatClearingEngine {
  public async executeStripeInstantPayout(_amount: number): Promise<never> {
    throw new Error('STRIPE_PAYOUT_ADAPTER_REQUIRED: No verified Stripe payout adapter is registered; no payout was submitted.');
  }
  public async processCryptoCardAuthorization(_auth: CardAuthorization): Promise<{ approved: false; declineReason: string }> {
    return { approved: false, declineReason: 'CARD_NETWORK_AUTHORIZATION_ADAPTER_REQUIRED' };
  }
}
export const ClearingEngine = new FiatClearingEngine();
