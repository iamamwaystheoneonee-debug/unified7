import { pathToFileURL } from 'node:url';
import {
  Contract, FetchRequest, getAddress, JsonRpcProvider, keccak256, ZeroAddress, type Provider,
} from 'ethers';

// Circle-issued native USDC on Ethereum Mainnet.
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
  if (u7d === ZeroAddress || u7d === USDC || custody === ZeroAddress || custody === USDC ||
      !/^0x[0-9a-f]{64}$/i.test(config.runtimeCodeHash)) {
    throw new Error('Provide a U7D deployment, designated custody address and expected runtime code hash.');
  }
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('Ethereum Mainnet is required.');
  const block = await provider.getBlock('finalized');
  if (!block?.hash) throw new Error('A finalized Ethereum block could not be read.');
  const blockTag = block.number;
  const [u7dCode, usdcCode] = await Promise.all([
    provider.getCode(u7d, blockTag),
    provider.getCode(USDC, blockTag),
  ]);
  if (u7dCode === '0x' || keccak256(u7dCode) !== config.runtimeCodeHash.toLowerCase() || usdcCode === '0x') {
    throw new Error('The configured runtime code or Circle USDC contract could not be verified.');
  }
  const token = new Contract(u7d, TOKEN_ABI, provider);
  const usdc = new Contract(USDC, TOKEN_ABI, provider);
  const [symbol, u7dDecimals, totalSupply, usdcDecimals, custodyBalance] = await Promise.all([
    token.symbol({ blockTag }),
    token.decimals({ blockTag }),
    token.totalSupply({ blockTag }),
    usdc.decimals({ blockTag }),
    usdc.balanceOf(custody, { blockTag }),
  ]);
  if (symbol !== 'U7D' || usdcDecimals !== 6n) throw new Error('The token metadata does not match U7D and Circle USDC.');
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error('The finalized block changed.');
  return {
    chainId: 1,
    blockNumber: blockTag,
    blockHash: block.hash,
    observedAt: new Date().toISOString(),
    u7d: { address: u7d, runtimeCodeHash: keccak256(u7dCode), decimals: Number(u7dDecimals), totalSupplyRaw: totalSupply.toString() },
    usdc: { address: USDC, custody, decimals: 6, balanceRaw: custodyBalance.toString() },
    eligibleReserve: null,
    coverage: null,
    eligibilityStatus: 'Custody ownership, segregation and encumbrances require independent verification.',
  };
}

export async function probeCircleMint(apiKey: string | undefined, request = fetch) {
  if (!apiKey?.trim()) return 'unconfigured';
  try {
    const response = await request('https://api.circle.com/v1/businessAccount/balances', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + apiKey.trim(), Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return 'http-' + response.status;
    const payload = await response.json();
    return Array.isArray(payload?.data?.available) ? 'authenticated' : 'unexpected-response';
  } catch {
    return 'unavailable';
  }
}

async function main() {
  const {
    ETHEREUM_RPC_URL: rpcUrl, U7D_CONTRACT_ADDRESS: u7d, U7D_RESERVE_ADDRESS: custody,
    U7D_RUNTIME_CODE_HASH: runtimeCodeHash, CIRCLE_MINT_API_KEY: circleKey,
  } = process.env;
  if (!rpcUrl || !u7d || !custody || !runtimeCodeHash) {
    console.error('Provide ETHEREUM_RPC_URL, U7D_CONTRACT_ADDRESS, U7D_RESERVE_ADDRESS and U7D_RUNTIME_CODE_HASH.');
    process.exitCode = 1;
    return;
  }
  let provider: JsonRpcProvider | undefined;
  try {
    const request = new FetchRequest(rpcUrl);
    request.timeout = 15_000;
    provider = new JsonRpcProvider(request);
    const observation = await observeU7dReserves(provider, { u7d, custody, runtimeCodeHash });
    console.log(JSON.stringify({ ...observation, circleMintProduction: await probeCircleMint(circleKey) }, null, 2));
  } catch {
    // RPC errors may include URLs with embedded provider credentials.
    console.error('U7D reserve observation failed. Check the Ethereum RPC, deployment and custody configuration.');
    process.exitCode = 1;
  } finally {
    provider?.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
