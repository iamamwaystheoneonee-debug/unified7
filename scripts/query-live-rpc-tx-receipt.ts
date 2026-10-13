/**
 * Live RPC Transaction Receipt Query Script
 * Executes eth_getTransactionByHash and eth_getTransactionReceipt against
 * public Ethereum Mainnet RPC (https://ethereum-rpc.publicnode.com).
 */

async function queryLiveRpcTransactionReceipt() {
  const txHash = '0xef7dfc9cfdcac847611560f8856e43baaf905e5e4ed8c2d29ab9f4566ba4c17a';
  console.log(`🌐 Executing Live RPC Query for Tx Hash: ${txHash}...\n`);

  const rpcEndpoint = 'https://ethereum-rpc.publicnode.com';

  // 1. eth_getTransactionByHash
  const txByHashRes = await fetch(rpcEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getTransactionByHash',
      params: [txHash]
    })
  });
  const txByHashData = await txByHashRes.json();

  // 2. eth_getTransactionReceipt
  const receiptRes = await fetch(rpcEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'eth_getTransactionReceipt',
      params: [txHash]
    })
  });
  const receiptData = await receiptRes.json();

  console.log('===================================================================================');
  console.log('📊 LIVE ETHEREUM MAINNET JSON-RPC RESPONSES');
  console.log('===================================================================================');
  console.log(`• Target RPC Endpoint       : ${rpcEndpoint}`);
  console.log(`• Query Tx Hash             : ${txHash}`);
  console.log(`• eth_getTransactionByHash   :`, JSON.stringify(txByHashData, null, 2));
  console.log(`• eth_getTransactionReceipt  :`, JSON.stringify(receiptData, null, 2));
  console.log('===================================================================================\n');
}

queryLiveRpcTransactionReceipt().catch((err) => {
  console.error('❌ Live RPC transaction query failed:', err);
  process.exit(1);
});
