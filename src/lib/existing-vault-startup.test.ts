import { describe, expect, it, vi } from 'vitest';
import { projectRegisteredWalletAddresses, readExistingVaultStartup, selectExistingVault, scopeSelectedVaultMetadata, openExactExistingVault, scopedVaultIsCurrent } from './existing-vault-startup';

const owner = 'fixture-owner';
const email = 'fixture@example.test';
const first = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const second = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const watch = '0xcccccccccccccccccccccccccccccccccccccccc';
const metadata = [{ id: 'local-a', address: first }, { id: 'unrelated', address: watch }];
const response = { success: true, source: 'AUTHENTICATED_USER_WALLET_RECORDS', scopeEmail: email, addresses: [first] };

describe('current account registered-wallet metadata projection', () => {
  it('deduplicates genuine public records and excludes watch-only, zero and malformed records', () => {
    const row = (id: string, address: string, assetSymbol = 'ETH') => ({ id, userId: owner, publicAddressEthereum: address, assetSymbol });
    expect(projectRegisteredWalletAddresses(owner, [
      row('first', first), row('same', first.toUpperCase().replace('0X','0x'), 'USDC'),
      row('watch-registered', watch), row('legacy-watch', watch, 'watch_eth'),
      row('zero', '0x' + '0'.repeat(40)), row('bad', 'invalid')
    ])).toEqual([first]);
  });
  it('fails closed if a foreign or malformed owner row reaches the projection', () => {
    expect(() => projectRegisteredWalletAddresses(owner, [{ id: 'foreign', userId: 'another', publicAddressEthereum: first, assetSymbol: 'ETH' }])).toThrow();
    expect(() => projectRegisteredWalletAddresses(owner, null)).toThrow();
  });
});

describe('existing encrypted wallet startup selection', () => {
  it('returns only the exact unambiguous matching ID/address and does not activate a signer', () => {
    expect(selectExistingVault([first.toUpperCase().replace('0X','0x'), first], metadata)).toEqual({
      status: 'matched', vault: { id: 'local-a', address: first }
    });
  });
  it('returns no match when registered addresses or local metadata are empty or unrelated', () => {
    expect(selectExistingVault([], metadata)).toEqual({ status: 'not-found' });
    expect(selectExistingVault([second], metadata)).toEqual({ status: 'not-found' });
    expect(selectExistingVault([first], [])).toEqual({ status: 'not-found' });
  });
  it('does not silently select multiple address or ID matches', () => {
    expect(selectExistingVault([first, second], [...metadata, { id: 'local-b', address: second }])).toEqual({ status: 'ambiguous' });
    expect(selectExistingVault([first], [...metadata, { id: 'duplicate-address', address: first }])).toEqual({ status: 'ambiguous' });
    expect(selectExistingVault([first], [...metadata, { id: 'local-a', address: second }])).toEqual({ status: 'unavailable' });
  });
  it('scopes panel data to the selected ID and exact address and fails closed on changes', () => {
    const selected = { id: 'local-a', address: first };
    expect(scopeSelectedVaultMetadata(selected, metadata)).toEqual([metadata[0]]);
    expect(scopeSelectedVaultMetadata(selected, [{ id: 'local-a', address: second }])).toEqual([]);
    expect(scopeSelectedVaultMetadata(selected, [...metadata, { id: 'unexpected-new-vault', address: first }])).toEqual([]);
    expect(scopeSelectedVaultMetadata(selected, [{ id: 'other', address: first }])).toEqual([]);
  });
});

describe('same-session metadata-only startup read', () => {
  it('does not read browser vault storage for a mismatched or unregistered owner response', async () => {
    const listMetadata = vi.fn().mockResolvedValue(metadata);
    for (const result of [{ ...response, scopeEmail: 'other@example.test' }, { ...response, source: 'PUBLIC_WATCH' }]) {
      expect(await readExistingVaultStartup({ scopeEmail: email, isCurrent: () => true, readRegistered: async () => result, listMetadata }))
        .toEqual({ state: { status: 'unavailable' }, registeredAddresses: [] });
    }
    expect(listMetadata).not.toHaveBeenCalled();
  });
  it('discards a pending response after logout or session switch before accessing metadata', async () => {
    let current = true;
    const listMetadata = vi.fn().mockResolvedValue(metadata);
    let resolve!: (value: unknown) => void;
    const request = readExistingVaultStartup({ scopeEmail: email, isCurrent: () => current, readRegistered: () => new Promise(r => { resolve = r; }), listMetadata });
    current = false;
    resolve(response);
    expect(await request).toBeNull();
    expect(listMetadata).not.toHaveBeenCalled();
  });
  it('discards a pending metadata result after scope termination', async () => {
    let current = true;
    const result = await readExistingVaultStartup({ scopeEmail: email, isCurrent: () => current, readRegistered: async () => response, listMetadata: async () => { current = false; return metadata; } });
    expect(result).toBeNull();
  });
  it('distinguishes storage failure and a successful locked match without claiming authority', async () => {
    const args = { scopeEmail: email, isCurrent: () => true, readRegistered: async () => response };
    expect(await readExistingVaultStartup({ ...args, listMetadata: async () => { throw Error('storage denied'); } })).toEqual({ state: { status: 'unavailable' }, registeredAddresses: [] });
    expect(await readExistingVaultStartup({ ...args, listMetadata: async () => metadata })).toEqual({ state: { status: 'matched', vault: { id: 'local-a', address: first } }, registeredAddresses: [first], localRecordsPresent: true });
  });
});

describe('exact existing vault route handoff', () => {
  const selected = { id: 'local-a', address: first };
  const discovery = { state: { status: 'matched' as const, vault: selected }, registeredAddresses: [first] };
  it('opens exactly the current matched ID, not the first unrelated local record', async () => {
    const open = vi.fn();
    await openExactExistingVault(selected, async () => discovery, () => true, open);
    expect(open).toHaveBeenCalledExactlyOnceWith(selected);
  });
  it('does not open changed, unmatched, ambiguous, or stale data', async () => {
    const open = vi.fn();
    for (const result of [null, { ...discovery, state: { status: 'not-found' as const } },
      { ...discovery, state: { status: 'ambiguous' as const } }, { ...discovery, state: { status: 'matched' as const, vault: { ...selected, id: 'new-id' } } }]) {
      await openExactExistingVault(selected, async () => result, () => true, open);
    }
    let current = true;
    await openExactExistingVault(selected, async () => { current = false; return discovery; }, () => current, open);
    expect(open).not.toHaveBeenCalled();
  });
  it('gates every scoped action on an active session and unchanged exact metadata', () => {
    expect(scopedVaultIsCurrent(selected, metadata[0], () => true)).toBe(true);
    expect(scopedVaultIsCurrent(selected, metadata[0], () => false)).toBe(false);
    expect(scopedVaultIsCurrent(selected, { id: selected.id, address: second }, () => true)).toBe(false);
    expect(scopedVaultIsCurrent(selected, undefined, () => true)).toBe(false);
    expect(scopedVaultIsCurrent(undefined, undefined)).toBe(true); // existing general panel unchanged
  });
});
