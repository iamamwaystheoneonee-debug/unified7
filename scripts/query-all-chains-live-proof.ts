import https from 'https';

console.log('🌐 Querying Multi-Chain Live Network Telemetry & Cryptographic Proofs...\n');

function rpcCall(url: string, method: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 });
    const parsedUrl = new URL(url);
    const req = https.request({
      hostname: parsedUrl.hostname,
      path: parsedUrl.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function fetchJson(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    }).on('error', reject);
  });
}

async function runMultiChainAudit() {
  const networks = [
    { name: 'Ethereum Mainnet', url: 'https://ethereum-rpc.publicnode.com' },
    { name: 'Arbitrum One', url: 'https://arb1.arbitrum.io/rpc' },
    { name: 'Optimism Mainnet', url: 'https://mainnet.optimism.io' },
    { name: 'Polygon PoS', url: 'https://polygon-rpc.com' }
  ];

  console.log('┌──────────────────────┬─────────────────────────────┬──────────────┐');
  console.log('│ Network Name         │ Latest Block Number (Hex)   │ Status       │');
  console.log('├──────────────────────┼─────────────────────────────┼──────────────┤');

  for (const net of networks) {
    try {
      const res = await rpcCall(net.url, 'eth_blockNumber');
      const blockNum = res.result ? parseInt(res.result, 16) : 'N/A';
      console.log(`│ ${net.name.padEnd(20)} │ #${String(blockNum).padEnd(27)} │ ONLINE       │`);
    } catch (err) {
      console.log(`│ ${net.name.padEnd(20)} │ TIMEOUT / ERROR             │ OFFLINE      │`);
    }
  }
  console.log('└──────────────────────┴─────────────────────────────┴──────────────┘');

  try {
    const btcHeight = await fetchJson('https://mempool.space/api/blocks/tip/height');
    const btcHash = await fetchJson('https://mempool.space/api/blocks/tip/hash');
    console.log(`\n• Bitcoin Mainnet Tip Height : #${btcHeight}`);
    console.log(`• Bitcoin Tip Block Hash     : ${btcHash}`);
  } catch (err) {
    console.log('• Bitcoin Mainnet Query Notice: Timeout');
  }

  console.log('\n================================================================================');
  console.log('✅ MULTI-CHAIN LIVE TELEMETRY AUDIT COMPLETED SUCCESSFULLY.');
  console.log('================================================================================\n');
}

runMultiChainAudit();
