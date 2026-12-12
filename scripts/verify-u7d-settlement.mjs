import {
  Contract, FetchRequest, getAddress, Interface, isHexString, JsonRpcProvider, keccak256, ZeroAddress,
} from 'ethers';

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const events = new Interface([
  'event Transfer(address indexed from, address indexed to, uint256 value)',
  'event Issued(bytes32 indexed referenceId, address indexed recipient, uint256 amount)',
  'event Redeemed(bytes32 indexed referenceId, address indexed holder, uint256 amount)',
]);
const {
  ETHEREUM_RPC_URL: rpcUrl,
  U7D_CONTRACT_ADDRESS: configuredToken,
  U7D_RUNTIME_CODE_HASH: expectedHash,
} = process.env;
const [action, txHash, participant, amountRaw, reference] = process.argv.slice(2);

let provider;
try {
  if (!rpcUrl || !configuredToken || !isHexString(expectedHash, 32)) {
    throw new Error('Set ETHEREUM_RPC_URL, U7D_CONTRACT_ADDRESS and U7D_RUNTIME_CODE_HASH.');
  }
  if (!['issue', 'redeem'].includes(action) || !isHexString(txHash, 32) ||
      !isHexString(reference, 32) || !/^[1-9][0-9]{0,77}$/.test(amountRaw ?? '')) {
    throw new Error('Provide issue or redeem, a transaction hash, a holder address, raw six-decimal units and a reference.');
  }
  const token = getAddress(configuredToken);
  const holder = getAddress(participant);
  if (holder === ZeroAddress || token === ZeroAddress || token === USDC) {
    throw new Error('The U7D contract or holder address is invalid.');
  }
  const amount = BigInt(amountRaw);
  if (amount >= (1n << 256n) || reference.toLowerCase() === '0x' + '00'.repeat(32) || holder === token) {
    throw new Error('Invalid settlement amount, reference or holder.');
  }
  const request = new FetchRequest(rpcUrl);
  request.timeout = 15_000;
  provider = new JsonRpcProvider(request);
  const [network, finalized, receipt] = await Promise.all([
    provider.getNetwork(), provider.getBlock('finalized'), provider.getTransactionReceipt(txHash),
  ]).catch(() => { throw new Error('Could not read the Ethereum Mainnet receipt.'); });
  if (network.chainId !== 1n || !receipt || receipt.status !== 1 || !finalized?.hash ||
      receipt.blockNumber > finalized.number || receipt.hash.toLowerCase() !== txHash.toLowerCase()) {
    throw new Error('The transaction is missing, unsuccessful, or not finalized on Ethereum Mainnet.');
  }
  const contract = new Contract(token, [
    'function issuer() view returns (address)',
    'function USDC() view returns (address)',
  ], provider);
  const blockTag = receipt.blockNumber;
  const [block, runtime, issuer, backingAsset] = await Promise.all([
    provider.getBlock(blockTag),
    provider.getCode(token, blockTag),
    contract.issuer({ blockTag }),
    contract.USDC({ blockTag }),
  ]).catch(() => { throw new Error('Could not verify the U7D contract at the receipt block.'); });
  if (block?.hash !== receipt.blockHash || runtime === '0x' || keccak256(runtime) !== expectedHash.toLowerCase() ||
      backingAsset !== USDC) {
    throw new Error('The finalized block, expected token runtime or backing asset does not match.');
  }

  const matchingLogs = (address, name, values) => {
    const expected = events.encodeEventLog(events.getEvent(name), values);
    return receipt.logs.filter(log => log.address === address && log.data === expected.data &&
      log.topics.length === expected.topics.length &&
      log.topics.every((topic, index) => topic === expected.topics[index]));
  };
  const issue = action === 'issue';
  const settlement = matchingLogs(token, issue ? 'Issued' : 'Redeemed', [reference, holder, amount]);
  const u7d = matchingLogs(token, 'Transfer', issue ? [ZeroAddress, holder, amount] : [holder, ZeroAddress, amount]);
  const usdc = matchingLogs(USDC, 'Transfer', issue ? [issuer, token, amount] : [token, holder, amount]);
  if (settlement.length !== 1 || u7d.length !== 1 || usdc.length !== 1) {
    throw new Error('The finalized receipt does not contain the expected U7D and USDC settlement.');
  }

  if ((await provider.getBlock(blockTag))?.hash !== receipt.blockHash) {
    throw new Error('The receipt block changed during settlement verification.');
  }

  console.log(JSON.stringify({
    action, transactionHash: receipt.hash, blockNumber: blockTag, blockHash: receipt.blockHash,
    token, holder, usdc: USDC, amountRaw, reference, settlementLogIndex: settlement[0].index,
  }, null, 2));
} catch (error) {
  console.error('U7D settlement verification failed. Check configuration, finality and matching events.');
  process.exitCode = 1;
} finally {
  provider?.destroy();
}
