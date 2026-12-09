import { Contract, ContractFactory, FetchRequest, getAddress, JsonRpcProvider, keccak256, zeroPadValue, ZeroAddress } from 'ethers';
import { compileU7dContract } from './compile-u7d-contract.mjs';

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const {
  ETHEREUM_RPC_URL: rpcUrl, U7D_ISSUER_ADDRESS: approvedIssuer, U7D_ISSUER_RUNTIME_HASH: approvedHash,
} = process.env;

let provider;
try {
  if (!rpcUrl || !approvedIssuer || !/^0x[0-9a-f]{64}$/i.test(approvedHash ?? '')) {
    throw new Error('Set ETHEREUM_RPC_URL, U7D_ISSUER_ADDRESS and U7D_ISSUER_RUNTIME_HASH.');
  }
  const issuer = getAddress(approvedIssuer);
  if (issuer === ZeroAddress || issuer === USDC) throw new Error('Set an approved issuer contract address.');
  const request = new FetchRequest(rpcUrl);
  request.timeout = 15_000;
  provider = new JsonRpcProvider(request);
  const network = await provider.getNetwork().catch(() => null);
  if (network?.chainId !== 1n) throw new Error('A live Ethereum Mainnet RPC is required.');
  const block = await provider.getBlock('finalized').catch(() => null);
  if (!block?.hash) throw new Error('Could not read a finalized Ethereum Mainnet block.');
  const options = { blockTag: block.number };
  const usdc = new Contract(USDC, [
    'function symbol() view returns (string)',
    'function decimals() view returns (uint8)',
  ], provider);
  const [issuerCode, usdcCode, symbol, decimals] = await Promise.all([
    provider.getCode(issuer, options.blockTag),
    provider.getCode(USDC, options.blockTag),
    usdc.symbol(options),
    usdc.decimals(options),
  ]).catch(() => { throw new Error('Could not verify the approved issuer and native USDC.'); });
  if (issuerCode === '0x' || keccak256(issuerCode) !== approvedHash.toLowerCase()) {
    throw new Error('The issuer runtime code does not match the approved Ethereum deployment.');
  }
  if (usdcCode === '0x' || symbol !== 'USDC' || decimals !== 6n) {
    throw new Error('Native Circle USDC could not be verified.');
  }
  if ((await provider.getBlock(block.number).catch(() => null))?.hash !== block.hash) {
    throw new Error('The finalized block changed during verification.');
  }
  const artifact = compileU7dContract();
  const immutableGroups = Object.values(artifact.immutableReferences);
  if (immutableGroups.length !== 1 || immutableGroups[0].length === 0) {
    throw new Error('Unexpected compiler immutable layout for the issuer.');
  }
  const runtime = Buffer.from(artifact.runtimeTemplate.slice(2), 'hex');
  const encodedIssuer = Buffer.from(zeroPadValue(issuer, 32).slice(2), 'hex');
  for (const { start, length } of immutableGroups[0]) {
    if (length !== encodedIssuer.length || start + length > runtime.length) {
      throw new Error('Invalid compiler immutable offset.');
    }
    encodedIssuer.copy(runtime, start);
  }
  const transaction = await new ContractFactory(artifact.abi, artifact.bytecode).getDeployTransaction(issuer);
  console.log(JSON.stringify({
    contract: artifact.contractName,
    compiler: artifact.compiler,
    issuer,
    issuerRuntimeCodeHash: keccak256(issuerCode),
    expectedRuntimeCodeHash: keccak256(runtime),
    usdc: USDC,
    verifiedAt: { blockNumber: block.number, blockHash: block.hash },
    deployment: { chainId: '0x1', data: transaction.data, value: '0x0' },
  }, null, 2));
} catch (error) {
  // Keep configured RPC URLs and other provider errors out of operator output.
  console.error(error instanceof TypeError ? 'Invalid deployment configuration.' : error.shortMessage ?? error.message);
  process.exitCode = 1;
} finally {
  provider?.destroy();
}
