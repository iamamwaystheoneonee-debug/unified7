import { getBitcoinRpcConfig, getLocalBitcoinBlockchainInfo } from '../server/bitcoin-rpc-client.ts';

async function run(): Promise<void> {
  console.log('[TEST] Checking explicitly configured Bitcoin Core RPC...');
  try {
    const config = getBitcoinRpcConfig();
    // Never print RPC username, password, or the full URL (which may contain sensitive query data).
    const endpoint = new URL(config.url);
    console.log(' - RPC endpoint host:', endpoint.host);
  } catch (error) {
    console.error('[BLOCKED] Bitcoin RPC is not configured securely:', error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  const info = await getLocalBitcoinBlockchainInfo();
  if (!info.connected) {
    console.error('[FAILED] Bitcoin Core node did not respond:', info.error);
    process.exitCode = 1;
    return;
  }

  console.log('[PASS] Authenticated Bitcoin Core RPC responded.');
  console.log(' - Chain:', info.chain);
  console.log(' - Blocks:', info.blocks);
  console.log(' - Headers:', info.headers);
  console.log(' - Verification progress:', info.verificationprogress);
  console.log(' - Pruned:', info.pruned);
}

run().catch(error => {
  console.error('[FAILED] Bitcoin RPC diagnostic:', error);
  process.exitCode = 1;
});
