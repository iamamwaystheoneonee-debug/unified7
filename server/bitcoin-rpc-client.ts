/**
 * Bitcoin Core JSON-RPC read-only client.
 * Never embeds credentials and never exposes transaction broadcast methods.
 */

export interface BitcoinRpcConfig {
  url: string;
  rpcUser: string;
  rpcPassword: string;
}

const READ_ONLY_METHODS = new Set([
  'getblockchaininfo',
  'getblockcount',
  'getbestblockhash',
  'getnetworkinfo',
  'getmempoolinfo',
  'getblockhash',
  'getblockheader',
  'getrawtransaction',
  'gettxout',
  'gettxoutsetinfo',
  'scantxoutset',
  'listunspent'
]);

export function getBitcoinRpcConfig(): BitcoinRpcConfig {
  return {
    url: String(process.env.BITCOIN_RPC_URL || 'http://127.0.0.1:8332').trim(),
    rpcUser: String(process.env.BITCOIN_RPC_USER || '').trim(),
    rpcPassword: String(process.env.BITCOIN_RPC_PASSWORD || '')
  };
}

export async function callBitcoinRpc(method: string, params: any[] = []): Promise<any> {
  if (!READ_ONLY_METHODS.has(method)) {
    throw new Error(`Bitcoin RPC method "${method}" is not permitted by the read-only client.`);
  }

  const config = getBitcoinRpcConfig();
  if (!config.url || !config.rpcUser || !config.rpcPassword) {
    throw new Error('BITCOIN_RPC_URL, BITCOIN_RPC_USER, and BITCOIN_RPC_PASSWORD must be explicitly configured.');
  }

  const credentials = Buffer.from(`${config.rpcUser}:${config.rpcPassword}`).toString('base64');
  const res = await fetch(config.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Basic ${credentials}`
    },
    body: JSON.stringify({
      jsonrpc: '1.0',
      id: `unified-btc-${Date.now()}`,
      method,
      params
    })
  });

  if (!res.ok) {
    throw new Error(`Bitcoin RPC HTTP error! status: ${res.status} ${res.statusText}`);
  }

  const json = await res.json() as any;
  if (json.error) {
    throw new Error(`Bitcoin RPC Error: ${json.error.message} (code ${json.error.code})`);
  }

  return json.result;
}

export async function getLocalBitcoinBlockchainInfo() {
  try {
    const info = await callBitcoinRpc('getblockchaininfo', []);
    return {
      connected: true,
      chain: info.chain,
      blocks: info.blocks,
      headers: info.headers,
      verificationprogress: info.verificationprogress,
      pruned: info.pruned
    };
  } catch (e: any) {
    return {
      connected: false,
      error: e.message
    };
  }
}
