import { Contract, FetchRequest, getAddress, JsonRpcProvider, keccak256, ZeroAddress, type Provider } from 'ethers';
import { pathToFileURL } from 'node:url';

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const TOKEN_ABI = [
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
];

export async function observeU7dReserves(
  provider: Provider,
  config: { u7d: string; custody: string; runtimeCodeHash: string },
) {
  const u7d = getAddress(config.u7d);
  const custody = getAddress(config.custody);
  if (u7d === ZeroAddress || u7d === USDC || custody === ZeroAddress ||
      !/^0x[0-9a-f]{64}$/i.test(config.runtimeCodeHash)) {
    throw new Error('U7D_OBSERVATION_INVALID_EXPECTATION');
  }
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('U7D_ETHEREUM_MAINNET_REQUIRED');
  const block = await provider.getBlock('finalized');
  if (!block?.hash) throw new Error('U7D_FINALIZED_BLOCK_UNAVAILABLE');
  const blockTag = block.number;
  const [u7dCode, usdcCode] = await Promise.all([
    provider.getCode(u7d, blockTag),
    provider.getCode(USDC, blockTag),
  ]);
  if (u7dCode === '0x' || keccak256(u7dCode).toLowerCase() !== config.runtimeCodeHash.toLowerCase() ||
      usdcCode === '0x') {
    throw new Error('U7D_RUNTIME_CODE_UNVERIFIED');
  }
  const token = new Contract(u7d, TOKEN_ABI, provider);
  const usdc = new Contract(USDC, TOKEN_ABI, provider);
  const [symbol, decimals, totalSupply, usdcDecimals, custodyBalance] = await Promise.all([
    token.symbol({ blockTag }),
    token.decimals({ blockTag }),
    token.totalSupply({ blockTag }),
    usdc.decimals({ blockTag }),
    usdc.balanceOf(custody, { blockTag }),
  ]);
  if (symbol !== 'U7D' || decimals !== 6n || usdcDecimals !== 6n) {
    throw new Error('U7D_TOKEN_METADATA_UNVERIFIED');
  }
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error('U7D_FINALIZED_BLOCK_CHANGED');
  return {
    chainId: 1,
    blockNumber: blockTag,
    blockHash: block.hash,
    observedAt: new Date().toISOString(),
    u7d: { address: u7d, runtimeCodeHash: keccak256(u7dCode), decimals: 6, totalSupplyRaw: totalSupply.toString() },
    usdc: { address: USDC, custody, decimals: 6, balanceRaw: custodyBalance.toString() },
    eligibleReserve: null,
    coverage: null,
    eligibilityStatus: 'Custody ownership, segregation and encumbrances require independent verification.',
  };
}

async function main() {
  const { ETHEREUM_RPC_URL: rpcUrl, U7D_CONTRACT_ADDRESS: u7d, U7D_RESERVE_ADDRESS: custody,
    U7D_RUNTIME_CODE_HASH: runtimeCodeHash } = process.env;
  if (!rpcUrl || !u7d || !custody || !runtimeCodeHash) {
    console.error('Configure the read-only Ethereum RPC, U7D address, custody address and runtime code hash.');
    process.exitCode = 1;
    return;
  }
  let provider: JsonRpcProvider | undefined;
  try {
    const request = new FetchRequest(rpcUrl);
    request.timeout = 15_000;
    provider = new JsonRpcProvider(request);
    console.log(JSON.stringify(await observeU7dReserves(provider, { u7d, custody, runtimeCodeHash }), null, 2));
  } catch {
    console.error('U7D reserve observation failed. Check the read-only RPC, deployment and custody configuration.');
    process.exitCode = 1;
  } finally {
    provider?.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
