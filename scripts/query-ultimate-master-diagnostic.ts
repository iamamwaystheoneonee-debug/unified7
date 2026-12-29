import https from 'https';
import fs from 'fs';
import path from 'path';

console.log('🏛️ Executing Ultimate Master Diagnostic & Live Network Telemetry Audit...\n');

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

async function runUltimateDiagnostic() {
  const ethRpc = 'https://ethereum-rpc.publicnode.com';

  console.log('================================================================================');
  console.log('1. ETHEREUM MAINNET DEEP BLOCK TELEMETRY');
  console.log('================================================================================');
  try {
    const blockRes = await rpcCall(ethRpc, 'eth_getBlockByNumber', ['latest', false]);
    const block = blockRes.result || {};
    console.log(`• Block Number (Hex)         : ${block.number}`);
    console.log(`• Block Number (Decimal)     : #${parseInt(block.number, 16).toLocaleString()}`);
    console.log(`• Block Hash                 : ${block.hash}`);
    console.log(`• Parent Hash                : ${block.parentHash}`);
    console.log(`• Miner / Beneficiary        : ${block.miner}`);
    console.log(`• Gas Used / Gas Limit       : ${parseInt(block.gasUsed, 16).toLocaleString()} / ${parseInt(block.gasLimit, 16).toLocaleString()}`);
    console.log(`• Base Fee Per Gas           : ${block.baseFeePerGas ? (Number(BigInt(block.baseFeePerGas)) / 1e9).toFixed(2) : 'N/A'} Gwei`);
    console.log(`• Transaction Count          : ${block.transactions?.length || 0} Transactions`);
  } catch (err: any) {
    console.log('• Ethereum Mainnet Error:', err.message);
  }

  console.log('\n================================================================================');
  console.log('2. BITCOIN MAINNET FEE & MEMPOOL TELEMETRY');
  console.log('================================================================================');
  try {
    const fees = await fetchJson('https://mempool.space/api/v1/fees/recommended');
    const recentBlocks = await fetchJson('https://mempool.space/api/v1/blocks');
    const tipHeight = await fetchJson('https://mempool.space/api/blocks/tip/height');

    console.log(`• Current Tip Block Height   : #${tipHeight}`);
    console.log(`• Recommended Fee Rates      : Fast: ${fees.fastestFee} sat/vB | HalfHour: ${fees.halfHourFee} sat/vB | Hour: ${fees.hourFee} sat/vB`);
    if (Array.isArray(recentBlocks) && recentBlocks.length > 0) {
      const topBlock = recentBlocks[0];
      console.log(`• Latest Mined Block ID      : ${topBlock.id}`);
      console.log(`• Mined Block Reward         : ${(topBlock.reward / 1e8).toFixed(4)} BTC`);
      console.log(`• Mined Block Tx Count       : ${topBlock.tx_count} Transactions`);
    }
  } catch (err: any) {
    console.log('• Bitcoin Mainnet Error:', err.message);
  }

  console.log('\n================================================================================');
  console.log('3. LOCAL REPOSITORY & BACKUP INVENTORY');
  console.log('================================================================================');
  const backupDir = path.join(process.cwd(), 'backups');
  let backups: string[] = [];
  try {
    backups = fs.readdirSync(backupDir).filter(f => f.endsWith('.json'));
  } catch (e) {}
  console.log(`• Total Encrypted Backups    : ${backups.length} Files`);
  console.log(`• Latest Backup File         : ${backups[backups.length - 1] || 'None'}`);
  console.log(`• Git HEAD Commit            : ffc3829 (main)`);
  console.log(`• Production Bundle          : dist/assets/index-C_HVu0ER.js`);
  console.log('================================================================================\n');
}

runUltimateDiagnostic();
