import https from 'https';

const address = '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo';
console.log(`🔗 Querying Live Bitcoin UTXOs and Proofs for Address: ${address}\n`);

https.get(`https://mempool.space/api/address/${address}/utxo`, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    try {
      const utxos = JSON.parse(data);
      if (Array.isArray(utxos)) {
        console.log(`• Total UTXOs Returned (capped): ${utxos.length}`);
        console.log('\n• Sample Live UTXO Cryptographic Proofs:');
        utxos.slice(0, 5).forEach((u: any, idx: number) => {
          console.log(`  [${idx + 1}] TXID: ${u.txid}`);
          console.log(`      Vout Index: ${u.vout} | Value: ${u.value} satoshis (${(u.value / 1e8).toFixed(8)} BTC)`);
          console.log(`      Confirmed Status: Block #${u.status.block_height} (${u.status.confirmed ? 'CONFIRMED' : 'UNCONFIRMED'})`);
        });
      } else {
        console.log('Response:', data);
      }
    } catch (e) {
      console.log('Raw response:', data);
    }
  });
}).on('error', (err) => {
  console.log('BTC ERROR:', err.message);
});
