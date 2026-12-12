import https from 'https';

const address = 'bc1q9057184275marcel001';
console.log(`🔍 Querying Bitcoin Explorer for address: ${address}`);

https.get(`https://mempool.space/api/address/${address}`, (res) => {
  let data = '';
  res.on('data', (chunk) => data += chunk);
  res.on('end', () => {
    console.log('BTC ADDRESS STATS:', data);

    https.get(`https://mempool.space/api/address/${address}/utxo`, (res2) => {
      let data2 = '';
      res2.on('data', (chunk) => data2 += chunk);
      res2.on('end', () => {
        console.log('BTC UTXOS:', data2);
      });
    });
  });
}).on('error', (err) => {
  console.log('BTC ERROR:', err.message);
});
