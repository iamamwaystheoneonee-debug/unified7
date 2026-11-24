import assert from 'node:assert/strict';

async function main() {
  const env = process.env as Record<string, string | undefined>;
  const original = {
    token: env.WISE_API_TOKEN,
    allAccess: env.WISE_ALL_ACCESS_KEY,
    personalToken: env.WISE_PERSONAL_TOKEN,
    accessToken: env.WISE_ACCESS_TOKEN,
    personal: env.WISE_PERSONAL_PROFILE_ID,
    business: env.WISE_BUSINESS_PROFILE_ID
  };
  const originalFetch = globalThis.fetch;

  try {
    delete env.WISE_API_TOKEN;
    delete env.WISE_ALL_ACCESS_KEY;
    delete env.WISE_PERSONAL_TOKEN;
    delete env.WISE_ACCESS_TOKEN;
    delete env.WISE_PERSONAL_PROFILE_ID;
    delete env.WISE_BUSINESS_PROFILE_ID;

    const wise = await import('../src/lib/wise-live-integration.js');
    await assert.rejects(
      () => wise.fetchWiseLiveBalances(),
      /WISE_API_TOKEN is not configured/
    );
    await assert.rejects(
      () => wise.getWiseTotalCashUSD(),
      /WISE_API_TOKEN is not configured/
    );

    env.WISE_API_TOKEN = 'test-wise-token-12345';
    env.WISE_PERSONAL_PROFILE_ID = '12345';
    env.WISE_BUSINESS_PROFILE_ID = '67890';

    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      let payload: any = {};
      if (url.endsWith('/v2/profiles')) {
        payload = [{ id: 12345, type: 'personal' }, { id: 67890, type: 'business' }];
      } else if (url.includes('/v4/profiles/') && url.includes('types=STANDARD')) {
        const profileId = Number(url.match(/profiles\/(\d+)/)?.[1]);
        payload = [{ id: profileId * 10, currency: 'USD', amount: { value: '125.50', currency: 'USD' } }];
      } else if (url.includes('/v4/profiles/') && url.includes('types=SAVINGS')) {
        payload = [];
      } else if (url.includes('/v4/profiles/')) {
        payload = [];
      } else if (url.includes('/v1/rates?source=CAD&target=USD')) {
        payload = [{ rate: 0.74 }];
      } else if (url.includes('/v3/profiles/12345/quotes')) {
        payload = {
          id: 'quote-123',
          paymentOptions: [{ payOut: 'BALANCE', targetAmount: 100, fee: { total: 1 }, rate: 1 }]
        };
      } else if (url.endsWith('/v1/transfers')) {
        payload = { id: 987654, status: 'incoming_payment_waiting' };
      } else if (url.includes('/payments')) {
        payload = { status: 'COMPLETED' };
      } else {
        throw new Error(`Unexpected Wise test URL: ${url}`);
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as typeof fetch;

    const balances = await wise.fetchWiseLiveBalances();
    assert.equal(balances.length, 2);
    assert.equal(balances.reduce((sum, balance) => sum + balance.amount, 0), 251);

    const snapshot = await wise.getWiseTotalCashUSD();
    assert.equal(snapshot.isLive, true);
    assert.equal(snapshot.totalUSD, 251);

    const idempotencyKey = '123e4567-e89b-42d3-a456-426614174000';
    const payout = await wise.executeWisePayout({
      sourceCurrency: 'USD',
      targetCurrency: 'CAD',
      sourceAmount: 100,
      recipientId: 555,
      idempotencyKey
    });
    assert.equal(payout.success, true);
    assert.equal(payout.transferId, 987654);
    assert.equal(payout.fundingStatus, 'FUNDED');

    const transferCall = calls.find(call =>
      call.url.endsWith('/v1/transfers') && call.init?.method === 'POST'
    );
    assert.ok(transferCall, 'Wise transfer request should be sent');
    const transferBody = JSON.parse(String(transferCall.init?.body));
    const headers = new Headers(transferCall.init?.headers);
    assert.equal(transferBody.customerTransactionId, idempotencyKey);
    assert.equal(headers.get('X-Idempotency-UUID'), idempotencyKey);

    await assert.rejects(() => wise.getWiseTransferStatus(0), /positive Wise transfer ID/);

    const source = (await import('node:fs')).readFileSync(
      (await import('node:path')).resolve(process.cwd(), 'src/lib/wise-live-integration.ts'),
      'utf8'
    );
    for (const synthetic of ['2478350.00', '185000.00', '101924057', '101924589']) {
      assert.ok(!source.includes(synthetic), `Synthetic Wise value remains: ${synthetic}`);
    }

    console.log('Wise data-integrity tests passed: no fabricated balances/profile defaults, live API reads, stable transfer idempotency, and strict transfer ID validation.');
  } finally {
    globalThis.fetch = originalFetch;
    if (original.token === undefined) delete env.WISE_API_TOKEN; else env.WISE_API_TOKEN = original.token;
    if (original.allAccess === undefined) delete env.WISE_ALL_ACCESS_KEY; else env.WISE_ALL_ACCESS_KEY = original.allAccess;
    if (original.personalToken === undefined) delete env.WISE_PERSONAL_TOKEN; else env.WISE_PERSONAL_TOKEN = original.personalToken;
    if (original.accessToken === undefined) delete env.WISE_ACCESS_TOKEN; else env.WISE_ACCESS_TOKEN = original.accessToken;
    if (original.personal === undefined) delete env.WISE_PERSONAL_PROFILE_ID; else env.WISE_PERSONAL_PROFILE_ID = original.personal;
    if (original.business === undefined) delete env.WISE_BUSINESS_PROFILE_ID; else env.WISE_BUSINESS_PROFILE_ID = original.business;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
