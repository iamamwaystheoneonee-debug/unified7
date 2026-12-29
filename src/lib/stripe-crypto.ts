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
  idempotencyKey?: string;
}): Promise<{ payoutId: string; status: string; hash?: string }> {
  const { stripeKey, amountUsd, destinationAddress, network, userId } = params;
  if (!stripeKey) throw new Error('Stripe key is missing.');
  const amountCents = Math.round(amountUsd * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('Invalid crypto payout amount');
  if (!['polygon', 'ethereum'].includes(network)) throw new Error('Unsupported payout network');
  if (!/^0x[0-9a-fA-F]{40}$/.test(destinationAddress) || /^0x0{40}$/i.test(destinationAddress)) throw new Error('Invalid payout destination');

  const financialAccount = String(process.env.STRIPE_FINANCIAL_ACCOUNT_ID || '').trim();
  if (!financialAccount) throw new Error('Stripe financial account is not configured');
  if (!params.idempotencyKey?.trim()) throw new Error('Crypto payout idempotency key is required');

  try {
    const res = await fetch('https://api.stripe.com/v1/treasury/outbound_transfers', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(params.idempotencyKey ? { 'Idempotency-Key': params.idempotencyKey } : {})
      },
      body: new URLSearchParams({
        amount: amountCents.toString(),
        currency: 'usd',
        financial_account: financialAccount,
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

    if (typeof json.id !== 'string' || !json.id.trim()) throw new Error('Stripe response missing payout ID');

    return {
      payoutId: json.id,
      status: json.status,
      hash: json.tracking_details?.crypto?.transaction_hash
    };
  } catch (err: any) {
    console.error('[STRIPE CRYPTO ERROR] Provider request failed');
    throw err;
  }
}
