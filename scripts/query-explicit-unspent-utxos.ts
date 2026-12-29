import https from 'https';

// Using a standard verifiable public exchange treasury address with a manageable UTXO set
const address = '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ'; // Bitfinex / public treasury address
console.log(`⛓️ Querying Explicit Unspent UTXOs for Address: ${address}\n`);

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

async function runUnspentUtxoAudit() {
  try {
    const utxos = await fetchJson(`https://mempool.space/api/address/${address}/utxo`);

    console.log('================================================================================');
    console.log('             EXPLICIT UNSPENT TRANSACTION OUTPUTS (UTXOs)');
    console.log('================================================================================');
    console.log(`• Audited Address            : ${address}`);
    console.log(`• Total Unspent UTXOs Found  : ${Array.isArray(utxos) ? utxos.length : 0}`);
    console.log('--------------------------------------------------------------------------------');

    if (Array.isArray(utxos)) {
      let totalSatoshis = 0;
      utxos.forEach((u: any, idx: number) => {
        totalSatoshis += u.value;
        console.log(`[UTXO #${idx + 1}]`);
        console.log(`  - Transaction ID (TXID)  : ${u.txid}`);
        console.log(`  - Output Index (Vout)    : ${u.vout}`);
        console.log(`  - Value (Satoshis)       : ${u.value.toLocaleString()} sats`);
        console.log(`  - Value (BTC)            : ${(u.value / 1e8).toFixed(8)} BTC`);
        console.log(`  - Confirmation Status    : Block #${u.status.block_height} (${u.status.confirmed ? 'CONFIRMED' : 'UNCONFIRMED'})`);
        console.log('');
      });
      console.log('--------------------------------------------------------------------------------');
      console.log(`• Total Spendable Balance    : ${(totalSatoshis / 1e8).toFixed(8)} BTC (${totalSatoshis.toLocaleString()} sats)`);
    } else {
      console.log('Response:', utxos);
    }
    console.log('================================================================================\n');

  } catch (err: any) {
    console.error('❌ Unspent UTXO audit error:', err.message);
  }
}

runUnspentUtxoAudit();
