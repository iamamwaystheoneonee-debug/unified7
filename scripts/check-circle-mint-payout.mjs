import { pathToFileURL } from 'node:url';

export async function readCircleMintPayout({ environment, payoutId, apiKey }, request = fetch) {
  const host = {
    sandbox: 'https://api-sandbox.circle.com',
    production: 'https://api.circle.com',
  }[environment];
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('Choose sandbox or production explicitly.');
  }
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(payoutId ?? '')) {
    throw new Error('Provide an existing Circle Mint payout UUID.');
  }
  if (!apiKey?.trim()) {
    throw new Error('Set CIRCLE_MINT_API_KEY in the execution environment.');
  }

  const response = await request(`${host}/v1/payouts/${payoutId}`, {
    headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Circle Mint payout lookup returned HTTP ${response.status}.`);
  }

  const { data } = await response.json();
  if (data?.id?.toLowerCase() !== payoutId.toLowerCase() ||
      typeof data.status !== 'string' || !data.status ||
      typeof data.amount?.amount !== 'string' || typeof data.amount?.currency !== 'string') {
    throw new Error('Circle Mint returned an incomplete or mismatched payout record.');
  }

  return {
    environment,
    payoutId: data.id,
    providerStatus: data.status,
    amount: data.amount.amount,
    currency: data.amount.currency,
    recipientId: data.destination?.type === 'address_book' ? data.destination.id : undefined,
    customerExternalRef: data.customerExternalRef,
    externalRef: data.externalRef,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [environment, payoutId] = process.argv.slice(2);
  try {
    const payout = await readCircleMintPayout({ environment, payoutId, apiKey: process.env.CIRCLE_MINT_API_KEY });
    console.log(JSON.stringify(payout, null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError || error instanceof TypeError ? 'Unable to read the Circle Mint payout response.' : error.message);
    process.exitCode = 1;
  }
}
