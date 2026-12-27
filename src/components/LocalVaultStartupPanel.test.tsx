import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { registeredEvmAddresses, localVaultAddresses, matchingVaultAddresses } from '../lib/local-vault-startup';
import { LocalVaultStartupView } from './LocalVaultStartupPanel';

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
    const rendered = renderToStaticMarkup(<LocalVaultStartupView registeredAddresses={[address]} onOpenVault={open} metadata={{status:'ready', addresses:local, hasRecords:true}} />);
    expect(rendered).toContain('Existing encrypted vault address matches');
    expect(rendered).toContain(address);
    expect(rendered).not.toContain(other);
    expect(rendered).not.toContain('private label');
    expect(rendered).toContain('does not unlock the vault');
  });
  it('does not expose unmatched local addresses or treat missing scope as ownership', () => {
    const metadata = { status: 'ready' as const, addresses: [other], hasRecords: true };
    const unmatched = renderToStaticMarkup(<LocalVaultStartupView registeredAddresses={[address]} onOpenVault={open} metadata={metadata} />);
    expect(unmatched).toContain('no address matches');
    expect(unmatched).not.toContain(other);
    const pending = renderToStaticMarkup(<LocalVaultStartupView registeredAddresses={undefined} onOpenVault={open} metadata={metadata} />);
    expect(pending).toContain('awaiting an authenticated registered wallet address');
    expect(pending).not.toContain(other);
  });
  it('distinguishes an empty profile from an unavailable store', () => {
    expect(renderToStaticMarkup(<LocalVaultStartupView registeredAddresses={undefined} onOpenVault={open} metadata={{status:'unavailable'}} />)).toContain('metadata is unavailable');
    expect(renderToStaticMarkup(<LocalVaultStartupView registeredAddresses={undefined} onOpenVault={open} metadata={{status:'ready', addresses:[], hasRecords:false}} />)).toContain('No existing local vault records');
  });
});
