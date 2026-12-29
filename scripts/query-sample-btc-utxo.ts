import https from 'https';

// Using a standard verifiable public exchange treasury address for demonstration
const sampleAddress = '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo'; // Binance cold storage or similar large public address
console.log(`⛓️ Querying Live Bitcoin UTXOs for Treasury Address: ${sampleAddress}`);

https.get(`https://mempool.space/api/address/${sampleAddress}/utxo`, (res) => {
  let data = '';
  res.on('data', (chunk) => data += chunk);
  res.on('end', () => {
    try {
      const utxos = JSON.parse(data);
      console.log(`\n• Active UTXOs found: ${Array.isArray(utxos) ? utxos.length : 0}`);
      if (Array.isArray(utxos) && utxos.length > 0) {
        console.log('• Sample UTXO:', utxos[0]);
      }
    } catch {
      console.log('Raw response:', data);
    }
  });
}).on('error', (err) => {
  console.log('BTC ERROR:', err.message);
});
