import { describe, expect, it, vi } from 'vitest';
import { registerExplicitPublicWatch } from './explicit-public-watch';

const address = '0x' + 'ab'.repeat(20);
const email = 'fixture@example.test';
const prior = { success: true, scopeEmail: email, source: 'AUTHENTICATED_USER_WALLET_RECORDS', addresses: [] };
const receipt = { success: true, scopeEmail: email, registered: 1, added: 1, ownership: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS', balancesChanged: false };
const response = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status });
const run = (request: typeof fetch, isCurrent = () => true, selected = address) =>
  registerExplicitPublicWatch({ address: selected, scopeEmail: email, isCurrent, request });

describe('deliberate read-only watch registration', () => {
  it('submits only one exact public address through the authenticated watch endpoint', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(prior)).mockResolvedValueOnce(response(receipt));
    expect(await run(request)).toBe('tracked');
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0][0]).toBe('/api/assets/registered-wallets');
    expect(request.mock.calls[1][0]).toBe('/api/assets/wallet-addresses');
    const init = request.mock.calls[1][1]!;
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.redirect).toBe('error');
    expect(init.body).toBe(JSON.stringify({ addresses: [{ chain: 'ethereum', address }] }));
    expect(new Headers(init.headers).get('X-U7-Expected-Account')).toBe(email);
  });
  it('does not submit if invalid, stale or another account is authenticated', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response({...prior, scopeEmail: 'other@example.test'}));
    expect(await run(request, () => false)).toBe('stale');
    expect(await run(request, () => true, 'invalid')).toBe('failed');
    expect(request).not.toHaveBeenCalled();
    expect(await run(request)).toBe('failed');
    expect(request).toHaveBeenCalledTimes(1);
    let current = true;
    const changed = vi.fn<typeof fetch>().mockImplementation(async () => { current = false; return response(prior); });
    expect(await run(changed, () => current)).toBe('stale');
    expect(changed).toHaveBeenCalledTimes(1);
  });
  it('returns only a generic failure if the response is rejected, foreign or claims authority or balance changes', async () => {
    for (const result of [response(receipt, 409), response({...receipt, scopeEmail:'other@example.test'}), response({...receipt, ownership:'VERIFIED'}), response({...receipt, balancesChanged:true}), response({...receipt, registered:2})]) {
      const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(prior)).mockResolvedValueOnce(result);
      expect(await run(request)).toBe('failed');
    }
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(prior)).mockRejectedValueOnce(new Error('private details'));
    expect(await run(request)).toBe('failed');
  });
  it('treats already tracked as a safe success and discards a completed response after session switch', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(prior)).mockResolvedValueOnce(response({...receipt, added:0}));
    expect(await run(request)).toBe('tracked');
    let current = true;
    const changed = vi.fn<typeof fetch>().mockResolvedValueOnce(response(prior)).mockImplementationOnce(async () => { current=false; return response(receipt); });
    expect(await run(changed, () => current)).toBe('stale');
  });
});
