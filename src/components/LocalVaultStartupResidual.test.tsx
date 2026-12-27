import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LocalVaultStartupView } from './LocalVaultStartupPanel';
import BlockchainWalletComponent from './BlockchainWalletComponent';
import { initialAppTab } from '../lib/u7-entry-route';

const address = '0x' + 'ab'.repeat(20);
const open = () => {};

describe('existing /u7 wallet startup residual regression', () => {
  it('does not open an unscoped vault when no local record matches', () => {
    const html = renderToStaticMarkup(<LocalVaultStartupView discovery={{state:{status:'not-found'},registeredAddresses:[address],localRecordsPresent:true}} onOpenVault={open} />);
    expect(html).toMatch(/<button[^>]*\sdisabled=""/);
  });
  it('does not activate an unscoped shortcut when metadata is missing', () => {
    const html = renderToStaticMarkup(<LocalVaultStartupView discovery={{state:{status:'not-found'},registeredAddresses:[address],localRecordsPresent:false}} onOpenVault={open} />);
    expect(html).toMatch(/<button[^>]*\sdisabled=""/);
  });
  it('renders actual wallet entry without a false green signer authority badge', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    try {
      expect(initialAppTab('/u7')).toBe('wallet');
      const html = renderToStaticMarkup(<BlockchainWalletComponent />);
      expect(html).not.toContain('Key Authority Active');
      expect(html).toContain('Signer not connected');
    } finally { vi.unstubAllGlobals(); }
  });
});
