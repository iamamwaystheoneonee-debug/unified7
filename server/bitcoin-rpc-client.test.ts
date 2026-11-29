import { afterEach, describe, expect, it, vi } from 'vitest';
import { callBitcoinRpc, getBitcoinRpcConfig } from './bitcoin-rpc-client.js';

describe('Bitcoin RPC configuration safety', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('supports the documented BTC_* environment variable names', () => {
    vi.stubEnv('BITCOIN_RPC_URL', '');
    vi.stubEnv('BITCOIN_RPC_USER', '');
    vi.stubEnv('BITCOIN_RPC_PASSWORD', '');
    vi.stubEnv('BTC_RPC_URL', 'http://127.0.0.1:18443');
    vi.stubEnv('BTC_RPC_USER', 'test-user');
    vi.stubEnv('BTC_RPC_PASSWORD', 'test-password');

    expect(getBitcoinRpcConfig()).toEqual({
      url: 'http://127.0.0.1:18443',
      rpcUser: 'test-user',
      rpcPassword: 'test-password',
    });
  });

  it('does not invent default RPC credentials or make an unauthenticated request', async () => {
    vi.stubEnv('BITCOIN_RPC_URL', '');
    vi.stubEnv('BITCOIN_RPC_USER', '');
    vi.stubEnv('BITCOIN_RPC_PASSWORD', '');
    vi.stubEnv('BTC_RPC_URL', '');
    vi.stubEnv('BTC_RPC_USER', '');
    vi.stubEnv('BTC_RPC_PASSWORD', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(getBitcoinRpcConfig()).toEqual({
      url: 'http://127.0.0.1:8332',
      rpcUser: '',
      rpcPassword: '',
    });
    await expect(callBitcoinRpc('getblockchaininfo')).rejects.toThrow('BITCOIN_RPC_CREDENTIALS_NOT_CONFIGURED');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
