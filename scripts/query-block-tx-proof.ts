import https from 'https';

console.log('⛓️ Querying Recent Bitcoin Block Transaction Proofs...');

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

async function runBlockTxProof() {
  try {
    const tipHash = await fetchJson('https://mempool.space/api/blocks/tip/hash');
    const txIds = await fetchJson(`https://mempool.space/api/block/${tipHash}/txids`);

    console.log(`• Tip Block Hash: ${tipHash}`);
    console.log(`• Total Transactions in Block: ${txIds.length}`);
    console.log(`• Sample Confirmed Transaction TXID #1: ${txIds[0]}`);
    console.log(`• Sample Confirmed Transaction TXID #2: ${txIds[1]}`);

    const txDetails = await fetchJson(`https://mempool.space/api/tx/${txIds[0]}`);
    console.log('\n• Cryptographic Transaction Proof Details:');
    console.log(`  - Txid: ${txDetails.txid}`);
    console.log(`  - Fee: ${txDetails.fee} sats`);
    console.log(`  - Size: ${txDetails.size} bytes | Weight: ${txDetails.weight}`);
    console.log(`  - Inputs Count: ${txDetails.vin.length} | Outputs Count: ${txDetails.vout.length}`);
    console.log(`  - Output #0 Value: ${txDetails.vout[0]?.value} satoshis (${(txDetails.vout[0]?.value / 1e8).toFixed(8)} BTC)`);
    console.log(`  - Output #0 Scriptpubkey Address: ${txDetails.vout[0]?.scriptpubkey_address || 'N/A (Op_Return / Multisig)'}`);

  } catch (err: any) {
    console.error('❌ Block tx proof error:', err.message);
  }
}

runBlockTxProof();
