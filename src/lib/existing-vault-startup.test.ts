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

// Vault creation/import must be committed, not merely accepted by a request.
// This fixture holds only synthetic encrypted metadata, never a signer or key.
function fakeVaultTransactions() {
  type Pending = { record: any; request: any; transaction: any };
  const pending: Pending[] = [];
  const committed = new Map<string, any>();
  const db = {
    transaction: () => {
      const transaction: any = { oncomplete: null, onabort: null, onerror: null, error: null,
        objectStore: () => ({
          add: (record: any) => {
            const request: any = { onsuccess: null, onerror: null, error: null };
            pending.push({ record, request, transaction });
            return request;
          },
        }),
      };
      return transaction;
    },
  };
  const indexedDB = {
    open: () => {
      const request: any = { onsuccess: null, onerror: null, result: db };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  };
  return {
    pending, committed, indexedDB,
    accepted(p: Pending) { p.request.onsuccess?.(); },
    complete(p: Pending) {
      if (committed.has(p.record.id)) throw Error('fixture duplicate must not commit');
      committed.set(p.record.id, p.record);
      p.transaction.oncomplete?.();
    },
    abort(p: Pending, error = new Error('fixture commit aborted')) {
      p.transaction.error = error;
      p.transaction.onabort?.();
    },
    failRequest(p: Pending) {
      p.request.error = new Error('fixture duplicate constraint');
      p.request.onerror?.();
      p.transaction.onabort?.();
    },
  };
}

async function vaultTransactionFixture() {
  vi.resetModules();
  const fixture = fakeVaultTransactions();
  vi.stubGlobal('indexedDB', fixture.indexedDB);
  if (typeof window !== 'undefined') vi.stubGlobal('window', { crypto: globalThis.crypto, indexedDB: fixture.indexedDB });
  return { fixture, storage: await import('./vault-storage') };
}

describe('encrypted vault durability before opening a receiving address', () => {
  const label = { label: 'Independent receiving fixture', address: first, network: 'Ethereum', coinSymbol: 'ETH' };
  const fixtureMaterial = { customFields: { purpose: 'synthetic durability fixture only' } };
  const passphrase = 'synthetic-test-passphrase-not-a-user-credential';

  it('new encrypted record reports success only after the write transaction commits', async () => {
    const { fixture, storage } = await vaultTransactionFixture();
    try {
      let settled = false;
      const operation = storage.saveVaultRecord('receiver-fixture', fixtureMaterial, passphrase, label)
        .then(record => { settled = true; return record; });
      await vi.waitFor(() => expect(fixture.pending).toHaveLength(1));
      const p = fixture.pending[0];
      fixture.accepted(p);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(settled).toBe(false);
      expect(fixture.committed.has('receiver-fixture')).toBe(false);
      fixture.complete(p);
      const record = await operation;
      expect(fixture.committed.get('receiver-fixture')).toBe(record);
      expect(record.metadata.label).toBe(label.label);
      expect(record.metadata.hasPrivateKey).toBe(false);
      expect(record.metadata.hasMnemonic).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it('rejects a late abort after request acceptance without creating a receiving record', async () => {
    const { fixture, storage } = await vaultTransactionFixture();
    try {
      const operation = storage.saveVaultRecord('aborted-receiver', fixtureMaterial, passphrase, label);
      const observed = operation.then(() => 'unexpected success', error => error.message);
      await vi.waitFor(() => expect(fixture.pending).toHaveLength(1));
      const p = fixture.pending[0];
      fixture.accepted(p);
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.abort(p);
      expect(await observed).toBe('fixture commit aborted');
      expect(fixture.committed.has('aborted-receiver')).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it('import waits for commit, rejects abort/duplicate, and preserves existing record identity', async () => {
    const { fixture, storage } = await vaultTransactionFixture();
    try {
      const encrypted = await storage.encryptSecrets(fixtureMaterial, passphrase);
      const record = { id: 'existing-fixture', vaultVersion: 1, kdf: 'PBKDF2-SHA256', iterations: 100000, ...encrypted,
        metadata: { id: 'existing-fixture', ...label, hasPrivateKey: false, hasMnemonic: false, createdAt: 1, updatedAt: 1 } };
      let settled = false;
      const importing = storage.importEncryptedKeystore(JSON.stringify(record)).then(value => { settled = true; return value; });
      await vi.waitFor(() => expect(fixture.pending).toHaveLength(1));
      fixture.accepted(fixture.pending[0]);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(settled).toBe(false);
      fixture.complete(fixture.pending[0]);
      expect(await importing).toEqual(record.metadata);
      const existing = fixture.committed.get(record.id);
      const duplicate = storage.importEncryptedKeystore(JSON.stringify({ ...record, metadata: { ...record.metadata, label: 'duplicate fixture' } }));
      const rejectedDuplicate = duplicate.then(() => 'unexpected success', error => error.message);
      await vi.waitFor(() => expect(fixture.pending).toHaveLength(2));
      fixture.failRequest(fixture.pending[1]);
      expect(await rejectedDuplicate).toBe('fixture duplicate constraint');
      expect(fixture.committed.get(record.id)).toBe(existing);
      const aborted = storage.importEncryptedKeystore(JSON.stringify({ ...record, id: 'new-fixture', metadata: { ...record.metadata, id: 'new-fixture' } }));
      const rejectedAbort = aborted.then(() => 'unexpected success', error => error.message);
      await vi.waitFor(() => expect(fixture.pending).toHaveLength(3));
      fixture.accepted(fixture.pending[2]);
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.abort(fixture.pending[2]);
      expect(await rejectedAbort).toBe('fixture commit aborted');
      expect(fixture.committed.has('new-fixture')).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
});
