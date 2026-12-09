import { BrowserProvider, Contract, getAddress, parseUnits, type Eip1193Provider } from 'ethers';
import { resolveAaveMarket } from './aave-v3-account';
import { executeAaveAction, type AaveAction } from './aave-v3-transactions';

export interface AaveWallet extends Eip1193Provider {
  on?(event: string, listener: () => void): void;
  removeListener?(event: string, listener: () => void): void;
}

export function getAaveWallet(): AaveWallet | undefined {
  return (window as Window & { ethereum?: AaveWallet }).ethereum;
}

export async function readAaveWallet(wallet: AaveWallet) {
  const [accounts, chain] = await Promise.all([
    wallet.request({ method: 'eth_accounts' }),
    wallet.request({ method: 'eth_chainId' }),
  ]);
  return {
    account: Array.isArray(accounts) && accounts.length ? getAddress(accounts[0]) : '',
    mainnet: typeof chain === 'string' && BigInt(chain) === 1n,
  };
}

export async function submitAaveAction(
  wallet: AaveWallet, account: string, action: AaveAction, asset: string, quantity: string,
  onBroadcast: (hash: string) => void,
) {
  const provider = new BrowserProvider(wallet);
  const assertWallet = async () => {
    const current = await readAaveWallet(wallet);
    if (!current.mainnet || current.account !== account || getAaveWallet() !== wallet) {
      throw new Error('The authorized wallet or network changed.');
    }
  };
  await assertWallet();
  const { pool } = await resolveAaveMarket(provider);
  const verifyMarket = async () => {
    const market = await resolveAaveMarket(provider);
    const reserves: { tokenAddress: string }[] = await market.dataProvider.getAllReservesTokens();
    if (market.pool !== pool || !reserves.some(reserve => getAddress(reserve.tokenAddress) === asset) ||
        await provider.getCode(asset) === '0x') {
      throw new Error('The selected asset is no longer a verified Aave reserve.');
    }
  };
  await verifyMarket();
  const token = new Contract(asset, [
    'function decimals() view returns (uint8)',
    'function allowance(address owner,address spender) view returns (uint256)',
  ], provider);
  if (!/^\d{1,78}(\.\d{1,80})?$/.test(quantity)) throw new Error('Enter a positive token amount.');
  const amount = parseUnits(quantity, Number(await token.decimals()));
  return executeAaveAction({
    assertWallet,
    verifyMarket,
    allowance: () => token.allowance(account, pool),
    simulate: call => provider.call(call),
    sendAndVerify: async call => {
      const hash: unknown = await wallet.request({
        method: 'eth_sendTransaction',
        params: [{ ...call, value: '0x0', chainId: '0x1' }],
      });
      if (typeof hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(hash)) {
        throw new Error('The wallet returned an invalid transaction hash.');
      }
      onBroadcast(hash);
      const receipt = await provider.waitForTransaction(hash, 2, 180_000);
      if (!receipt || receipt.status !== 1 || receipt.hash !== hash) {
        throw new Error('A successful Ethereum transaction receipt could not be verified.');
      }
      const transaction = await provider.getTransaction(hash);
      const block = await provider.getBlock(receipt.blockNumber);
      if (!transaction || transaction.chainId !== 1n || transaction.from !== call.from ||
          transaction.to !== call.to || transaction.data !== call.data || transaction.value !== 0n ||
          transaction.blockHash !== receipt.blockHash || block?.hash !== receipt.blockHash) {
        throw new Error('The confirmed transaction does not match the requested Aave call.');
      }
      return hash;
    },
  }, { account, pool, action, asset, amount });
}
