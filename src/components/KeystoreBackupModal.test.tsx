import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KeystoreBackupModal } from './KeystoreBackupModal';
import type { VaultMetadata } from '../lib/vault-storage';

const fixture: VaultMetadata = {
  id: 'metadata-only-fixture',
  label: 'Existing local fixture',
  hasMnemonic: false,
  hasPrivateKey: false,
  createdAt: 1,
  updatedAt: 1,
};

describe('Vault Keystore & Audit profile menu modal', () => {
  it('opens with the same optional vault props omitted by the App profile entry', () => {
    expect(() => renderToStaticMarkup(<KeystoreBackupModal isOpen={true} onClose={() => {}} />)).not.toThrow();
  });

  it('keeps the closed profile entry hidden', () => {
    expect(renderToStaticMarkup(<KeystoreBackupModal isOpen={false} onClose={() => {}} />)).toBe('');
  });

  it('renders supplied existing public metadata without any key access', () => {
    const markup = renderToStaticMarkup(<KeystoreBackupModal isOpen={true} onClose={() => {}} vaults={[fixture]} />);
    expect(markup).toContain('Existing local fixture');
    expect(markup).toContain('metadata-only-fixture');
  });

  it('renders an explicitly empty vault inventory without throwing', () => {
    expect(() => renderToStaticMarkup(<KeystoreBackupModal isOpen={true} onClose={() => {}} vaults={[]} />)).not.toThrow();
  });
});
