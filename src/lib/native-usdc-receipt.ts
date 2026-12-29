import { getAddress, Interface, isHexString, type Provider } from 'ethers';

export const ETHEREUM_USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';

const usdc = new Interface([
  'function transfer(address to,uint256 amount) returns (bool)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);

export async function verifyNativeUsdcReceipt(
  provider: Provider,
  hash: string,
  fromAddress: string,
  toAddress: string,
  amount: bigint,
) {
  if (!isHexString(hash, 32) || amount <= 0n) {
    throw new Error('USDC_SETTLEMENT_INVALID_EXPECTATION');
  }
  const from = getAddress(fromAddress);
  const to = getAddress(toAddress);
  if (from === to || to === ETHEREUM_USDC || /^0x0{40}$/i.test(to)) {
    throw new Error('USDC_SETTLEMENT_INVALID_EXPECTATION');
  }

  const [receipt, transaction, network] = await Promise.all([
    provider.getTransactionReceipt(hash),
    provider.getTransaction(hash),
    provider.getNetwork(),
  ]);
  const data = usdc.encodeFunctionData('transfer', [to, amount]);
  if (network.chainId !== 1n || !receipt || receipt.status !== 1 ||
      receipt.hash.toLowerCase() !== hash.toLowerCase() ||
      !transaction || transaction.chainId !== 1n ||
      getAddress(transaction.from) !== from ||
      !transaction.to || getAddress(transaction.to) !== ETHEREUM_USDC ||
      transaction.data !== data || transaction.value !== 0n ||
      transaction.blockHash !== receipt.blockHash) {
    throw new Error('USDC_SETTLEMENT_TRANSACTION_MISMATCH');
  }

  const [canonical, confirmations, finalized] = await Promise.all([
    provider.getBlock(receipt.blockNumber),
    receipt.confirmations(),
    provider.getBlock('finalized'),
  ]);
  const expected = usdc.encodeEventLog(usdc.getEvent('Transfer')!, [from, to, amount]);
  const matches = receipt.logs.filter(log => log.address.toLowerCase() === ETHEREUM_USDC.toLowerCase() &&
    log.data === expected.data && log.topics.length === expected.topics.length &&
    log.topics.every((topic, index) => topic === expected.topics[index]));
  if (canonical?.hash !== receipt.blockHash || confirmations < 2 ||
      !finalized || finalized.number < receipt.blockNumber || matches.length !== 1) {
    throw new Error('USDC_SETTLEMENT_FINALITY_OR_EVENT_UNVERIFIED');
  }
  return receipt;
}
