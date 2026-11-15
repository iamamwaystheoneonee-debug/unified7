import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetSecret = vi.hoisted(() => vi.fn());

vi.mock('../src/lib/secrets-manager.js', () => ({
  secretsManager: {
    getSecret: mockGetSecret
  }
}));

import { generateSovereignWalletPassJWT } from '../src/lib/google-wallet-pass.js';

const passData = {
  userId: 'test-user',
  userName: 'Test User',
  userEmail: 'test@example.com',
  usdBalance: 0,
  totalPortfolioUsd: 0,
  walletAddress: '',
  topHoldings: []
};

describe('Google Wallet pass signing', () => {
  beforeEach(() => {
    mockGetSecret.mockReset();
  });

  it('fails closed when the Secrets Manager does not provide signing configuration', async () => {
    mockGetSecret.mockResolvedValue('');

    await expect(generateSovereignWalletPassJWT(passData))
      .rejects.toThrow('GOOGLE_WALLET_CREDENTIALS_NOT_CONFIGURED');

    expect(mockGetSecret).toHaveBeenCalledWith('GOOGLE_WALLET_ISSUER_ID');
    expect(mockGetSecret).toHaveBeenCalledWith('GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL');
    expect(mockGetSecret).toHaveBeenCalledWith('GOOGLE_WALLET_PRIVATE_KEY');
  });

  it('does not replace a failed RS256 signature with a fallback token', async () => {
    mockGetSecret.mockImplementation(async (name: string) => (
      name === 'GOOGLE_WALLET_PRIVATE_KEY' ? 'invalid-test-key' : 'configured-test-value'
    ));

    await expect(generateSovereignWalletPassJWT(passData))
      .rejects.toThrow('GOOGLE_WALLET_SIGNING_FAILED');
  });
});
