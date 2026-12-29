import https from 'https';

console.log('⛓️ Querying Live Bitcoin Blockchain Status (Mempool.space API)...');

https.get('https://mempool.space/api/blocks/tip/height', (res) => {
  let height = '';
  res.on('data', (chunk) => height += chunk);
  res.on('end', () => {
    console.log(`\n• Latest Bitcoin Block Height: #${height}`);

    https.get('https://mempool.space/api/v1/fees/recommended', (res2) => {
      let fees = '';
      res2.on('data', (chunk) => fees += chunk);
      res2.on('end', () => {
        console.log(`• Recommended Bitcoin Fee Rates: ${fees}\n`);
      });
    });
  });
}).on('error', (err) => {
  console.log('BTC BLOCKCHAIN ERROR:', err.message);
});
