/**
 * Read-only Ethereum RPC diagnostic.
 *
 * The previous script generated a transaction hash from local text, debited a
 * hardcoded wallet, and wrote a completed ledger transaction without signing
 * or broadcasting any raw transaction. This replacement performs only public
 * RPC reads. It never accesses private keys, sends a transaction, or mutates
 * the ledger.
 */
async function runReadOnlyEthereumDiagnostic() {
  const rpc = String(process.env.ETHEREUM_RPC_URL || 'https://ethereum-rpc.publicnode.com');
  const request = async (method: string, params: any[] = []) => {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`Ethereum RPC HTTP ${response.status}`);
    const body: any = await response.json();
    if (body.error) throw new Error(String(body.error.message || 'Ethereum RPC error'));
    return body.result;
  };

  const [blockHex, chainHex] = await Promise.all([
    request('eth_blockNumber'),
    request('eth_chainId')
  ]);
  const blockNumber = Number(BigInt(blockHex));
  const chainId = Number(BigInt(chainHex));
  if (!Number.isSafeInteger(blockNumber) || chainId !== 1) throw new Error('Unexpected Ethereum RPC network identity.');

  console.log(JSON.stringify({
    status: 'READ_ONLY_RPC_VERIFIED',
    network: 'Ethereum Mainnet',
    chainId,
    latestBlock: blockNumber,
    rpcEndpoint: new URL(rpc).host,
    transactionSubmitted: false,
    ledgerMutated: false,
    privateKeysAccessed: false,
    timestamp: new Date().toISOString()
  }, null, 2));
}

runReadOnlyEthereumDiagnostic().catch(error => {
  console.error('[READ_ONLY_ETHEREUM_RPC_FAILED]', error?.message || error);
  process.exitCode = 1;
});
