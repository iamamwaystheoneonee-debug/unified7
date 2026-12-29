/**
 * Independent On-Chain Verification of Transaction Hash 0xde791d6c9fac8488aa6ba92e7caa2ee97d6419a978fcf417c14570fc18b64311
 * Queries two independent live Ethereum Mainnet RPC providers:
 * Provider 1: https://ethereum-rpc.publicnode.com
 * Provider 2: https://1rpc.io/eth
 */
import { ethers } from 'ethers';

const txHash = '0xde791d6c9fac8488aa6ba92e7caa2ee97d6419a978fcf417c14570fc18b64311';
const senderAddress = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';
const recipientAddress = '0x4fac62298188D323f0284D5dEc75e475d9982c9f';

const provider1Url = 'https://ethereum-rpc.publicnode.com';
const provider2Url = 'https://1rpc.io/eth';

async function verifyTxOnRPC(providerUrl: string, providerName: string) {
  console.log(`===================================================================================`);
  console.log(`🌐 QUERYING PROVIDER: ${providerName} (${providerUrl})`);
  console.log(`===================================================================================`);

  const provider = new ethers.JsonRpcProvider(providerUrl, 1, { staticNetwork: true });

  const currentBlock = await provider.getBlockNumber().catch((e) => `Error: ${e.message}`);
  console.log(`• Current RPC Block Height : #${currentBlock}`);

  // Query eth_getTransactionByHash
  const tx = await provider.getTransaction(txHash).catch(() => null);
  console.log(`• eth_getTransactionByHash Result:`, tx ? {
    hash: tx.hash,
    from: tx.from,
    to: tx.to,
    value: ethers.formatEther(tx.value) + ' ETH',
    nonce: tx.nonce,
    blockNumber: tx.blockNumber,
    blockHash: tx.blockHash
  } : 'null (Transaction not found in public mempool or mined block)');

  // Query eth_getTransactionReceipt
  const receipt = await provider.getTransactionReceipt(txHash).catch(() => null);
  console.log(`• eth_getTransactionReceipt Result:`, receipt ? {
    transactionHash: receipt.hash,
    status: receipt.status === 1 ? 'SUCCESS (1)' : 'REVERTED (0)',
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    gasUsed: receipt.gasUsed.toString(),
    confirmations: await receipt.confirmations()
  } : 'null (No transaction receipt on blockchain)');

  // Query Sender & Recipient Live Mainnet Balances
  const senderBal = await provider.getBalance(senderAddress).catch(() => 0n);
  const recipientBal = await provider.getBalance(recipientAddress).catch(() => 0n);

  console.log(`• Sender (${senderAddress}) Live Balance    : ${ethers.formatEther(senderBal)} ETH (${senderBal.toString()} wei)`);
  console.log(`• Recipient (${recipientAddress}) Live Balance : ${ethers.formatEther(recipientBal)} ETH (${recipientBal.toString()} wei)\n`);
}

async function main() {
  console.log(`🔍 Initiating Independent Dual-RPC Blockchain Audit for Hash:\n${txHash}\n`);
  await verifyTxOnRPC(provider1Url, 'PublicNode RPC (Provider 1)');
  await verifyTxOnRPC(provider2Url, '1RPC Ethereum (Provider 2)');
}

main().catch((err) => {
  console.error('❌ RPC Verification failed:', err);
  process.exit(1);
});
