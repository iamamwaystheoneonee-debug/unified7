/**
 * Bitcoin Core JSON-RPC client.
 * Requires explicitly configured credentials; never uses sample/default secrets.
 */
import { randomUUID } from 'node:crypto';

export interface BitcoinRpcConfig {
  url: string;
  rpcUser: string;
  rpcPassword: string;
}

export function getBitcoinRpcConfig(): BitcoinRpcConfig {
  // Accept both the documented BTC_* names and the legacy Docker BITCOIN_* names.
  // No fallback credentials or default RPC endpoint are permitted.
  const url = process.env.BTC_RPC_URL || process.env.BITCOIN_RPC_URL;
  const rpcUser = process.env.BTC_RPC_USER || process.env.BITCOIN_RPC_USER;
  const rpcPassword = process.env.BTC_RPC_PASSWORD || process.env.BITCOIN_RPC_PASSWORD;

  if (!url || !rpcUser || !rpcPassword) {
    throw new Error('BITCOIN_RPC_URL, BITCOIN_RPC_USER and BITCOIN_RPC_PASSWORD must be configured.');
  }

  const parsed = new URL(url);
  const isLoopbackHttp = parsed.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !isLoopbackHttp) {
    throw new Error('Bitcoin RPC must use HTTPS, except for an explicitly local loopback node.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Do not embed Bitcoin RPC credentials in BITCOIN_RPC_URL; use the dedicated secret variables.');
  }

  return { url: parsed.toString(), rpcUser, rpcPassword };
}

export async function callBitcoinRpc<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
  if (!/^[a-z][a-z0-9_]*$/i.test(method)) throw new Error('Invalid Bitcoin RPC method name.');
  const config = getBitcoinRpcConfig();
  const credentials = Buffer.from(`${config.rpcUser}:${config.rpcPassword}`).toString('base64');

  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Basic ${credentials}`,
    },
    body: JSON.stringify({ jsonrpc: '1.0', id: randomUUID(), method, params }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Bitcoin RPC HTTP error: ${response.status} ${response.statusText}`);
  }

  const payload = await response.json() as {
    result: T;
    error: { code: number; message: string } | null;
  };
  if (payload.error) {
    throw new Error(`Bitcoin RPC error ${payload.error.code}: ${payload.error.message}`);
  }
  if (!Object.prototype.hasOwnProperty.call(payload, 'result')) {
    throw new Error('Bitcoin RPC response did not contain a result field.');
  }
  return payload.result;
}

export async function getLocalBitcoinBlockchainInfo() {
  try {
    const info = await callBitcoinRpc<{
      chain: string;
      blocks: number;
      headers: number;
      verificationprogress: number;
      pruned: boolean;
    }>('getblockchaininfo');
    return {
      connected: true,
      chain: info.chain,
      blocks: info.blocks,
      headers: info.headers,
      verificationprogress: info.verificationprogress,
      pruned: info.pruned,
    };
  } catch (error) {
    return {
      connected: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
