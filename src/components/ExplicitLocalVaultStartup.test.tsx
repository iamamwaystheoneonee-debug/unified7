import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LocalVaultStartupPanel, { ExplicitLocalVaultStartupView } from './LocalVaultStartupPanel';
import { readExistingVaultStartup, openExplicitExistingVault, readVaultAddressQuery } from '../lib/existing-vault-startup';

const registered = '0x' + 'a1'.repeat(20);
const local = '0x' + 'b2'.repeat(20);
const unrelated = '0x' + 'c3'.repeat(20);
const email = 'fixture@example.test';
const records = [{id: 'unrelated', address: unrelated, label: 'private local label'}, {id: 'chosen', address: local}];
const response = {success: true, source: 'AUTHENTICATED_USER_WALLET_RECORDS', scopeEmail: email, addresses: [registered]};
const args = {scopeEmail: email, isCurrent: () => true, readRegistered: async () => response, listMetadata: async () => records};
const view = (address: string, failed = false) => renderToStaticMarkup(
  <ExplicitLocalVaultStartupView address={address} failed={failed} onAddressChange={() => {}} onOpenVault={() => {}} />);

describe('independent existing local vault startup', () => {
  it('keeps registered account discovery unchanged and opens exactly the explicitly chosen local record', async () => {
    expect((await readExistingVaultStartup(args))?.state.status).toBe('not-found');
    const discover = () => readExistingVaultStartup({...args, explicitAddress: local});
    const result = await discover();
    expect(result).toEqual({state: {status: 'matched', vault: {id: 'chosen', address: local}}, registeredAddresses: [registered], localRecordsPresent: true});
    const markup = view(local);
    expect(markup).toContain('Local self-custody vault');
    expect(markup).toMatch(/<button(?:(?!\sdisabled=)[^>])*?>Track this public address \(read-only\)<\/button>/);
    expect(markup).toContain('unlock');
    expect(markup).toContain('separate from the registered wallet');
    expect(markup).not.toContain('private local label');
    expect(markup).not.toContain(unrelated);
    expect(markup).not.toContain(registered);
    expect(markup).toMatch(/<button(?:(?!\sdisabled=)[^>])*?>Open selected local vault<\/button>/);
    const open = vi.fn();
    expect(await openExplicitExistingVault(discover, () => true, open)).toBe(true);
    expect(open).toHaveBeenCalledExactlyOnceWith({id: 'chosen', address: local});
  });
  it('does not open without a fresh explicit unique match; query only prefills a public address', async () => {
    expect(readVaultAddressQuery('/u7', '?vaultAddress=' + local)).toBe(local);
    expect(readVaultAddressQuery('/u7', '?vaultAddress=' + local + '&vaultAddress=' + unrelated)).toBe('');
    expect(readVaultAddressQuery('/dashboard', '?vaultAddress=' + local)).toBe('');
    expect(readVaultAddressQuery('/u7', '?vaultAddress=not-an-address')).toBe('');
    expect(view('invalid')).toMatch(/<button[^>]*disabled=""[^>]*>Open selected local vault<\/button>/);
    expect(view('invalid')).toMatch(/<button[^>]*disabled=""[^>]*>Track this public address \(read-only\)<\/button>/);
    expect(view(local)).not.toContain('Unable to open');
    for (const listMetadata of [async () => [], async () => [{id: 'only', address: registered}], async () => [...records, {id: 'dup', address: local}]]) {
      const result = await readExistingVaultStartup({...args, explicitAddress: local, listMetadata});
      expect(result?.state.status).not.toBe('matched');
      expect(view(local, true)).toContain('Unable to open the requested local vault');
    }
    const listMetadata = vi.fn().mockResolvedValue(records);
    expect((await readExistingVaultStartup({...args, explicitAddress: 'invalid', listMetadata}))?.state.status).not.toBe('matched');
    expect(listMetadata).not.toHaveBeenCalled();
  });
  it('mounts the actual startup panel with query-prefilled input only', () => {
    const fetch = vi.fn(), open = vi.fn();
    vi.stubGlobal('window', {location: {pathname: '/u7', search: '?vaultAddress=' + local}});
    vi.stubGlobal('fetch', fetch);
    try {
      const markup = renderToStaticMarkup(<LocalVaultStartupPanel scopeEmail={email} sessionCurrent={() => true} onOpenVault={open} />);
      expect(markup).toContain('value=\"' + local + '\"');
      expect(markup).not.toContain(unrelated);
      expect(markup).not.toContain('Unable to open');
      expect(fetch).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();
    } finally {vi.unstubAllGlobals();}
  });
  it('never discovers local records for another session; opening rechecks identity and session', async () => {
    const listMetadata = vi.fn().mockResolvedValue(records);
    expect((await readExistingVaultStartup({...args, explicitAddress: local, readRegistered: async () => ({...response, scopeEmail: 'different@example.test'}), listMetadata}))?.state.status).toBe('unavailable');
    expect(listMetadata).not.toHaveBeenCalled();
    let current = true;
    expect(await readExistingVaultStartup({...args, explicitAddress: local, isCurrent: () => current, listMetadata: async () => {current = false; return records;}})).toBeNull();
    const open = vi.fn();
    let reads = 0;
    const changed = () => readExistingVaultStartup({...args, explicitAddress: local, listMetadata: async () => ++reads === 1 ? records : [{id: 'changed', address: local}]});
    expect(await openExplicitExistingVault(changed, () => true, open)).toBe(false);
    expect(reads).toBe(2);
    current = true;
    expect(await openExplicitExistingVault(async () => {current = false; return readExistingVaultStartup({...args, explicitAddress: local});}, () => current, open)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});
