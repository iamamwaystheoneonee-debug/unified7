import { BrowserProvider, Contract, getAddress, Interface, isHexString, parseUnits, ZeroAddress, type Eip1193Provider, type Provider } from 'ethers';

export const ETHEREUM_USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const usdc = new Interface([
  'function transfer(address to,uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);

export async function verifyNativeUsdcReceipt(
  provider: Provider, hash: string, from: string, to: string, amount: bigint,
) {
  const [receipt, transaction, network] = await Promise.all([
    provider.getTransactionReceipt(hash), provider.getTransaction(hash), provider.getNetwork(),
  ]);
  const data = usdc.encodeFunctionData('transfer', [to, amount]);
  if (network.chainId !== 1n || !receipt || receipt.status !== 1 || receipt.hash !== hash ||
      !transaction || transaction.chainId !== 1n || transaction.from !== from ||
      transaction.to !== ETHEREUM_USDC || transaction.data !== data || transaction.value !== 0n ||
      transaction.blockHash !== receipt.blockHash) {
    throw new Error('The Ethereum receipt does not match the requested USDC transfer.');
  }
  const [canonical, confirmations, finalized] = await Promise.all([
    provider.getBlock(receipt.blockNumber), receipt.confirmations(), provider.getBlock('finalized'),
  ]);
  const expected = usdc.encodeEventLog(usdc.getEvent('Transfer')!, [from, to, amount]);
  const settled = receipt.logs.some(log => log.address === ETHEREUM_USDC && log.data === expected.data &&
    log.topics.length === expected.topics.length && log.topics.every((topic, i) => topic === expected.topics[i]));
  if (canonical?.hash !== receipt.blockHash || confirmations < 2 || !finalized || finalized.number < receipt.blockNumber || !settled) {
    throw new Error('The USDC settlement event or its confirmations could not be verified.');
  }
  return receipt;
}

export async function sendNativeUsdc(
  wallet: Eip1193Provider, account: string, recipient: string, quantity: string,
  onBroadcast: (hash: string) => void,
) {
  const from = getAddress(account);
  const to = getAddress(recipient.trim());
  if (to === ZeroAddress || to === ETHEREUM_USDC || to === from) throw new Error('Enter a different valid Ethereum recipient.');
  if (!/^\d{1,72}(\.\d{1,6})?$/.test(quantity)) throw new Error('Enter a USDC amount with at most six decimal places.');
  const amount = parseUnits(quantity, 6);
  if (amount === 0n) throw new Error('The USDC amount must be positive.');

  const checkWallet = async () => {
    const [accounts, chain] = await Promise.all([
      wallet.request({ method: 'eth_accounts' }),
      wallet.request({ method: 'eth_chainId' }),
    ]);
    if (!Array.isArray(accounts) || !accounts[0] || getAddress(accounts[0]) !== from ||
        typeof chain !== 'string' || BigInt(chain) !== 1n ||
        (window as Window & { ethereum?: Eip1193Provider }).ethereum !== wallet) {
      throw new Error('Use the connected wallet on Ethereum Mainnet and review the transfer again.');
    }
  };

  await checkWallet();
  const provider = new BrowserProvider(wallet);
  const [code, balance] = await Promise.all([
    provider.getCode(ETHEREUM_USDC),
    new Contract(ETHEREUM_USDC, usdc, provider).balanceOf(from),
  ]);
  if (code === '0x') throw new Error('Native USDC contract code could not be verified.');
  if (balance < amount) throw new Error('Your confirmed wallet balance is insufficient for this USDC transfer.');

  const call = { from, to: ETHEREUM_USDC, data: usdc.encodeFunctionData('transfer', [to, amount]), value: '0x0' };
  const result = await provider.call(call);
  if (!usdc.decodeFunctionResult('transfer', result)[0]) throw new Error('USDC rejected the transfer in preflight.');
  await provider.estimateGas(call);
  await checkWallet();

  const hash: unknown = await wallet.request({
    method: 'eth_sendTransaction', params: [{ ...call, chainId: '0x1' }],
  });
  if (typeof hash !== 'string' || !isHexString(hash, 32)) {
    throw new Error('The wallet returned no valid transaction hash. Check wallet activity before retrying.');
  }
  onBroadcast(hash);
  const receipt = await provider.waitForTransaction(hash, 2, 180_000);
  if (!receipt) throw new Error('The transfer has not been confirmed. Check its status before retrying.');
  await verifyNativeUsdcReceipt(provider, hash, from, to, amount);
  return hash;
}
