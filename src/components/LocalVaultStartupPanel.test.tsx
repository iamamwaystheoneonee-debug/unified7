import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { registeredEvmAddresses, localVaultAddresses, matchingVaultAddresses } from '../lib/local-vault-startup';
import { LocalVaultStartupView } from './LocalVaultStartupPanel';
import type { ExistingVaultDiscovery } from '../lib/existing-vault-startup';

const address = '0x' + 'ab'.repeat(20);
const other = '0x' + 'cd'.repeat(20);
const ledger = { source: 'INTERNAL_LEDGER', evidence: 'INTERNAL_LEDGER_RECORD', walletRecordId: 'owner-1' };
const observation = { source: 'ONCHAIN_RPC', address, addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', walletRecordId: 'owner-1' };
const snapshot = (...observations: unknown[]) => ({ success: true, observations });
const open = () => {};

describe('existing encrypted wallet startup', () => {
  it('accepts only authenticated and corroborated registered wallet addresses, deduplicated', () => {
    expect(registeredEvmAddresses(snapshot(ledger, observation, {...observation, address: address.toUpperCase()}))).toEqual([address]);
    expect(registeredEvmAddresses(snapshot(ledger, {...observation, addressEvidence: 'USER_WALLET_AND_IMPORTED_REGISTRY'}))).toEqual([address]);
  });
  it('excludes public watches, imported records, malformed, orphaned and failed snapshots', () => {
    expect(registeredEvmAddresses(snapshot(ledger,
      {...observation, addressEvidence: 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'},
      {...observation, source: 'IMPORTED_REGISTRY'},
      {...observation, walletRecordId: 'different-owner'},
      {...observation, address: 'invalid'},
      null,
      {...ledger, walletRecordId: 'watch-2'},
      {...observation, walletRecordId: 'watch-2'}
    ))).toEqual([]);
    expect(registeredEvmAddresses({...snapshot(ledger, observation), refreshFailed: true})).toEqual([]);
    expect(registeredEvmAddresses({success: false, observations: [ledger, observation]})).toEqual([]);
  });
  it('retains public metadata addresses only and matches case-insensitively without an injected provider', () => {
    const local = localVaultAddresses([{id:'vault-a', address:address.toUpperCase(), label:'private label'}, {id:'vault-b', address:other}, null, {id:'bad', address:'invalid'}]);
    expect(matchingVaultAddresses([address], local)).toEqual([address]);
    const discovery: ExistingVaultDiscovery = { state: {status:'matched', vault:{id:'vault-a',address}}, registeredAddresses:[address], localRecordsPresent:true };
    const rendered = renderToStaticMarkup(<LocalVaultStartupView discovery={discovery} onOpenVault={open} />);
    expect(rendered).toContain('Existing encrypted vault — locked');
    expect(rendered).toContain(address);
    expect(rendered).not.toContain(other);
    expect(rendered).not.toContain('private label');
    expect(rendered).not.toContain('vault-a');
    expect(rendered).toContain('does not unlock the vault');
    expect(rendered).not.toMatch(/<button[^>]*\sdisabled=""/);
  });
  it('does not expose unmatched local addresses or enable an unscoped shortcut', () => {
    const unmatched = renderToStaticMarkup(<LocalVaultStartupView discovery={{ state:{status:'not-found'}, registeredAddresses:[address], localRecordsPresent:true }} onOpenVault={open} />);
    expect(unmatched).toContain('no address matches');
    expect(unmatched).not.toContain(other);
    expect(unmatched).toMatch(/<button[^>]*\sdisabled=""/);
    const pending = renderToStaticMarkup(<LocalVaultStartupView discovery={{ state:{status:'not-found'}, registeredAddresses:[] }} onOpenVault={open} />);
    expect(pending).toContain('No current authenticated registered wallet address');
    expect(pending).not.toContain(other);
    expect(pending).toMatch(/<button[^>]*\sdisabled=""/);
  });
  it('distinguishes an empty profile, unavailable store and ambiguous selection', () => {
    const render = (discovery: ExistingVaultDiscovery) => renderToStaticMarkup(<LocalVaultStartupView discovery={discovery} onOpenVault={open} />);
    expect(render({state:{status:'unavailable'},registeredAddresses:[]})).toContain('metadata is unavailable');
    expect(render({state:{status:'not-found'},registeredAddresses:[address],localRecordsPresent:false})).toContain('No existing local vault records');
    const ambiguous = render({state:{status:'ambiguous'},registeredAddresses:[address],localRecordsPresent:true});
    expect(ambiguous).toContain('Multiple existing encrypted vault records');
    expect(ambiguous).toMatch(/<button[^>]*\sdisabled=""/);
  });
});
