import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import BlockchainWalletComponent from './BlockchainWalletComponent';
import { initialAppTab } from '../lib/u7-entry-route';

const registered = '0x1111111111111111111111111111111111111111';
const fixture = { status: 'matched', vault: { id: 'synthetic-local-vault', address: registered } } as const;

function walletMarkup(startup?: unknown) {
  vi.stubGlobal('localStorage', { getItem: () => null });
  try {
    expect(initialAppTab('/u7')).toBe('wallet');
    // Render the actual wallet entry component, with public fixture metadata only.
    return renderToStaticMarkup(<BlockchainWalletComponent {...({ vaultStartup: startup, onOpenExistingVault: () => {} } as any)} />);
  } finally { vi.unstubAllGlobals(); }
}

describe('/u7 existing wallet startup', () => {
  it('offers the exact matching existing vault as locked, not as a signer', () => {
    const html = walletMarkup(fixture);
    expect(html).toContain('Existing encrypted vault — locked');
    expect(html).toContain(registered);
    expect(html).toContain('Open existing encrypted vault');
    expect(html).not.toContain('Key Authority Active');
  });
  it('does not claim signer authority with no connected wallet', () => {
    const html = walletMarkup({ status: 'not-found' });
    expect(html).not.toContain('Key Authority Active');
    expect(html).not.toContain('Open existing encrypted vault');
    expect(html).toContain('Signer not connected');
  });
});
