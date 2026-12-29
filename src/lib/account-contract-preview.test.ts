import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseContractPreviewRequest, resolveContractPreviewTarget, scanContractPreview } from './account-contract-preview';

const addr = (n: number) => '0x' + n.toString(16).padStart(40, '0');
const block = { number: 123, hash: '0x' + 'ab'.repeat(32), timestamp: 1000 };
const target = { addressId: 'watch-demo', address: addr(100), label: 'watch', network: 'EVM', addressEvidence: 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED' as const };
const makeReader = () => ({
  getNetwork: async () => 1,
  getBlock: async (_tag: string | number) => block,
  balanceOf: async (_contract: string, _owner: string, _block: number) => 0n,
  decimals: async (_contract: string, _block: number) => 18,
});

test('strict bounded candidate list, canonical dedupe, no balances or claimed symbols accepted', () => {
  const body = { walletId: 'watch-demo', chainId: 1, contracts: [addr(10), addr(10).toUpperCase().replace('0X', '0x')] };
  assert.deepEqual(parseContractPreviewRequest(body), { walletId: 'watch-demo', chainId: 1, contracts: [addr(10)] });
  for (const invalid of [
    { ...body, chainId: 11155111 }, { ...body, walletId: '' }, { ...body, contracts: [] },
    { ...body, contracts: [addr(0)] }, { ...body, contracts: [addr(1), 'bogus'] },
    { ...body, contracts: Array.from({ length: 51 }, (_, i) => addr(i + 1)) },
    { ...body, contracts: [{ address: addr(1), symbol: 'USD', amount: 99 }] },
    { ...body, walletAddress: addr(100) }, { ...body, chainId: '1' },
  ]) assert.throws(() => parseContractPreviewRequest(invalid));
});

test('target comes only from exact account-scoped persisted wallet and preserves watch provenance', () => {
  const rows = [
    { id: 'watch-demo', userId: 'user-a', publicAddressEthereum: addr(100), assetSymbol: 'WATCH_ETHEREUM_TEST' },
    { id: 'wallet-other', userId: 'user-b', publicAddressEthereum: addr(101) },
    { id: 'wallet-own', user_id: 'user-a', publicAddressEthereum: addr(102) },
  ];
  assert.equal(resolveContractPreviewTarget('user-a', 'watch-demo', rows)?.addressEvidence, 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED');
  assert.equal(resolveContractPreviewTarget('user-a', 'wallet-own', rows)?.addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');
  assert.equal(resolveContractPreviewTarget('user-a', 'wallet-other', rows), null);
  assert.equal(resolveContractPreviewTarget('user-a', 'missing', rows), null);
});

test('only positive balance queries metadata; zero, positive, unknown are separated at pinned block', async () => {
  const reader = makeReader(); const metadata: string[] = [];
  reader.balanceOf = async (contract, owner, height) => {
    assert.equal(owner, target.address); assert.equal(height, 123);
    if (contract === addr(2)) return 1234500n;
    if (contract === addr(3)) throw Error('sensitive RPC detail');
    return 0n;
  };
  reader.decimals = async (contract, height) => { assert.equal(height, 123); metadata.push(contract); return 6; };
  const result = await scanContractPreview(1, target, [addr(1), addr(2), addr(3)], reader);
  assert.deepEqual(result.coverage, { requested: 3, positive: 1, zero: 1, unknown: 1 });
  assert.deepEqual(metadata, [addr(2)]);
  assert.equal(result.status, 'PARTIAL'); assert.equal(result.spendability, 'NOT_ASSERTED');
  assert.equal(result.addressEvidence, target.addressEvidence);
  assert.equal(result.entries[1].formattedAmount, '1.2345');
  assert.equal(result.entries[2].rawAmount, null);
  assert.ok(!JSON.stringify(result).includes('sensitive RPC detail'));
});

test('block hash changes make all entries unknown, not zero or positive', async () => {
  const reader = makeReader();
  reader.getBlock = async (tag) => typeof tag === 'number' ? { ...block, hash: '0x' + 'cd'.repeat(32) } : block;
  const result = await scanContractPreview(1, target, [addr(1), addr(2)], reader);
  assert.deepEqual(result.coverage, { requested: 2, positive: 0, zero: 0, unknown: 2 });
  assert.equal(result.status, 'FAILED');
  assert.equal(result.block, null);
});

test('wrong network fails closed without balance reads; unknown metadata does not invent decimals', async () => {
  const reader = makeReader();
  let reads = 0;
  reader.getNetwork = async () => 56;
  reader.balanceOf = async () => { reads++; return 123n; };
  assert.equal((await scanContractPreview(1, target, [addr(1)], reader)).coverage.unknown, 1);
  assert.equal(reads, 0);
  reader.getNetwork = async () => 1;
  reader.decimals = async () => { throw Error('metadata unavailable'); };
  const result = await scanContractPreview(1, target, [addr(1)], reader);
  assert.equal(result.coverage.positive, 1);
  assert.equal(result.entries[0].rawAmount, '123');
  assert.equal(result.entries[0].formattedAmount, null);
  assert.equal(result.status, 'PARTIAL');
});

test('preview handler is account-scoped, MFA protected, and rejects cross-account wallet without RPC', async () => {
  const { createContractPreviewHandler } = await import('../../api/account-contract-preview');
  let calls = 0;
  const handler = createContractPreviewHandler({
    readAccount: id => id === 'user-a' ? { email: 'test@example.invalid', twoFactorEnabled: true, mfaVersion: 2 } : null,
    isRevoked: () => false,
    readWallets: _id => [{ id: 'watch-demo', userId: 'user-a', publicAddressEthereum: target.address, assetSymbol: 'WATCH_ETHEREUM_TEST' },
      { id: 'other-wallet', userId: 'user-b', publicAddressEthereum: addr(101) }],
    preview: async (request, selected) => { calls++; return scanContractPreview(request.chainId, selected, request.contracts, makeReader()); },
  });
  const invoke = async (user: any, body: any, expected?: string) => {
    let status = 200, payload: any;
    const response = { setHeader() {}, status(code: number) { status = code; return this; }, json(out: any) { payload = out; return this; } };
    await handler({ user, body, get: () => expected }, response);
    return { status, payload };
  };
  const user = { id: 'user-a', mfa: true, sid: 'fixture-session', exp: Math.floor(Date.now()/1000)+120, mfaVersion: 2 };
  const body = { walletId: 'watch-demo', chainId: 1, contracts: [addr(1)] };
  assert.equal((await invoke(undefined, body)).status, 401);
  assert.equal((await invoke({ ...user, mfa: false }, body, 'test@example.invalid')).status, 403);
  assert.equal((await invoke(user, body)).status, 409);
  assert.equal((await invoke(user, body, 'other@example.invalid')).status, 409);
  assert.equal((await invoke(user, { ...body, walletId: 'other-wallet' }, 'test@example.invalid')).status, 404);
  assert.equal((await invoke(user, { ...body, symbol: 'USDC' }, 'test@example.invalid')).status, 400);
  assert.equal(calls, 0);
  const response = await invoke(user, body, 'test@example.invalid');
  assert.equal(response.status, 200); assert.equal(response.payload.coverage.zero, 1);
  assert.equal(response.payload.spendability, 'NOT_ASSERTED'); assert.equal(calls, 1);
});

test('revocation, expiry and MFA rotation during RPC discard result before reply', async () => {
  const { createContractPreviewHandler } = await import('../../api/account-contract-preview');
  for (const mode of ['revoked','expired','mfa-rotated','mfa-disabled']) {
    let revoked = false, time = 100_000, version = 2, enabled = true;
    const handler = createContractPreviewHandler({
      readAccount: () => ({email:'test@example.invalid',twoFactorEnabled:enabled,mfaVersion:version}),
      readWallets: () => [{id:'watch-demo',userId:'user-a',publicAddressEthereum:target.address,assetSymbol:'WATCH_ETHEREUM_TEST'}],
      isRevoked: () => revoked,
      now: () => time,
      preview: async (request, selected) => {
        if(mode==='revoked') revoked=true;
        if(mode==='expired') time=200_000;
        if(mode==='mfa-rotated') version++;
        if(mode==='mfa-disabled') enabled=false;
        return scanContractPreview(request.chainId,selected,request.contracts,makeReader());
      },
    });
    let status=200,payload:any;
    await handler({user:{id:'user-a',mfa:true,sid:'fixture',exp:150,mfaVersion:2},body:{walletId:'watch-demo',chainId:1,contracts:[addr(1)]},get:()=> 'test@example.invalid'},
      {setHeader(){},status(code:number){status=code;return this;},json(out:any){payload=out;return this;}});
    assert.equal(status,mode.startsWith('mfa')?403:401);
    assert.equal(payload.coverage,undefined);
    assert.equal(payload.entries,undefined);
  }
});
