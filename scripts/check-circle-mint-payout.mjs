import { pathToFileURL } from 'node:url';

async function readCircleMintRecord({ environment, id, apiKey, resource }, request) {
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('Choose sandbox or production explicitly.');
  }
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id ?? '')) {
    throw new Error('Provide an existing Circle Mint record UUID.');
  }
  if (!apiKey?.trim()) {
    throw new Error('Set CIRCLE_MINT_API_KEY in the execution environment.');
  }

  const host = environment === 'sandbox' ? 'https://api-sandbox.circle.com' : 'https://api.circle.com';
  const response = await request(`${host}/v1/${resource}/${id}`, {
    headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Circle Mint lookup returned HTTP ${response.status}.`);
  }

  const { data } = await response.json();
  if (typeof data?.id !== 'string' || data.id.toLowerCase() !== id.toLowerCase() ||
      typeof data.status !== 'string' || !data.status) {
    throw new Error('Circle Mint returned an incomplete or mismatched record.');
  }

  return data;
}

export async function readCircleMintRecipient({ environment, recipientId, apiKey }, request = fetch) {
  const data = await readCircleMintRecord({ environment, id: recipientId, apiKey, resource: 'addressBook/recipients' }, request);
  if (typeof data.chain !== 'string' || !data.chain || typeof data.address !== 'string' || !data.address) {
    throw new Error('Circle Mint returned a recipient without a chain or address.');
  }
  return { environment, recipientId: data.id, providerStatus: data.status, chain: data.chain, address: data.address,
    addressTag: data.addressTag };
}

export async function readCircleMintPayout({ environment, payoutId, apiKey }, request = fetch) {
  const data = await readCircleMintRecord({ environment, id: payoutId, apiKey, resource: 'payouts' }, request);
  if (typeof data.amount?.amount !== 'string' || typeof data.amount?.currency !== 'string') {
    throw new Error('Circle Mint returned a payout without an amount or currency.');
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
  const [environment, id, resource = 'payout'] = process.argv.slice(2);
  const apiKey = process.env.CIRCLE_MINT_API_KEY;
  try {
    if (resource !== 'payout' && resource !== 'recipient') {
      throw new Error('Choose payout or recipient as the optional third argument.');
    }
    const record = resource === 'recipient'
      ? await readCircleMintRecipient({ environment, recipientId: id, apiKey })
      : await readCircleMintPayout({ environment, payoutId: id, apiKey });
    console.log(JSON.stringify(record, null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError || error instanceof TypeError ? 'Unable to read the Circle Mint response.' : error.message);
    process.exitCode = 1;
  }
}
