/**
 * Stripe Crypto Payout Service
 * Handles USDC payouts on Polygon and Ethereum networks.
 */

export async function dispatchStripeCryptoPayout(params: {
  stripeKey: string;
  amountUsd: number;
  destinationAddress: string;
  network: 'polygon' | 'ethereum';
  userId: string;
  idempotencyKey: string;
}): Promise<{ payoutId: string; status: string; hash?: string }> {
  const { stripeKey, amountUsd, destinationAddress, network, userId, idempotencyKey } = params;
  if (!stripeKey) throw new Error('Stripe key is missing.');
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) throw new Error('Payout amount must be a positive finite USD amount.');
  if (!['polygon', 'ethereum'].includes(network)) throw new Error('Unsupported crypto payout network.');
  if (!/^0x[a-fA-F0-9]{40}$/.test(String(destinationAddress || ''))) throw new Error('Destination must be a valid EVM wallet address.');
  const financialAccountId = String(process.env.STRIPE_FINANCIAL_ACCOUNT_ID || '').trim();
  if (!financialAccountId) throw new Error('STRIPE_FINANCIAL_ACCOUNT_ID is not configured.');
  if (!String(idempotencyKey || '').trim()) throw new Error('A stable payout idempotency key is required.');

  const amountCents = Math.round(amountUsd * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents < 1) throw new Error('Payout amount is below the supported USD cent precision.');

  // Do not log wallet destinations or other financial identifiers.


  try {
    const res = await fetch('https://api.stripe.com/v1/treasury/outbound_transfers', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': String(idempotencyKey).trim()
      },
      body: new URLSearchParams({
        amount: amountCents.toString(),
        currency: 'usd',
        financial_account: financialAccountId,
        'destination_payment_method_data[type]': 'usdc',
        'destination_payment_method_data[usdc][network]': network,
        'destination_payment_method_data[usdc][wallet_address]': destinationAddress,
        description: `Crypto payout for user ${userId}`
      })
    });

    const json = await res.json() as any;
    if (!res.ok) {
      throw new Error(json?.error?.message || 'Stripe crypto payout failed.');
    }

    const payoutId = String(json?.id || '').trim();
    if (!payoutId) throw new Error('Stripe returned no identifiable payout resource; settlement state remains unknown.');
    return {
      payoutId,
      status: String(json?.status || 'unknown'),
      hash: typeof json?.tracking_details?.crypto?.transaction_hash === 'string'
        ? json.tracking_details.crypto.transaction_hash
        : undefined
    };
  } catch (err: any) {
    console.error('[STRIPE CRYPTO ERROR]', String(err?.message || 'provider request failed'));
    throw err;
  }
}
