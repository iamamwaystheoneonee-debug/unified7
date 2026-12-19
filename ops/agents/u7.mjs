#!/data/data/com.termux/files/usr/bin/node
import { execFileSync, spawnSync } from 'node:child_process';
import { requireTermuxRuntime } from '../termux/runtime.mjs';

const origin = 'https://sovereigns.ca';
async function read(path) {
  const response = await fetch(origin + path, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)
  });
  if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('application/json')) {
    throw new Error('Invalid service response');
  }
  return response.json();
}

const networks = {
  ethereum: 1, avalanche: 43114, optimism: 10, bsc: 56,
  polygon: 137, arbitrum: 42161, base: 8453,
};
const defaults = {
  ethereum: 'https://ethereum-rpc.publicnode.com',
  avalanche: 'https://api.avax.network/ext/bc/C/rpc',
};
const hexHash = /^0x[0-9a-f]{64}$/i;
const rawHash = /^[0-9a-f]{64}$/i;
function check(ok) {
  if (!ok) throw new Error('Inconsistent network evidence');
}
function quantity(value) {
  check(typeof value === 'string' && /^0x[0-9a-f]+$/i.test(value));
  return BigInt(value);
}
async function request(url, body) {
  const endpoint = new URL(url);
  check(endpoint.protocol === 'https:');
  const response = await fetch(endpoint, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
    ...(body && {method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)}),
  });
  if (!response.ok) throw new Error('Provider unavailable');
  return response;
}
async function evm(network, hash) {
  const id = networks[network];
  const url = process.env['EVM_RPC_URL_' + id] || defaults[network];
  if (!url) {
    console.error('Configure EVM_RPC_URL_' + id + ' for this network.');
    throw new Error();
  }
  async function rpc(method, ...params) {
    const data = await (await request(url, {jsonrpc:'2.0', id:1, method, params})).json();
    check(data.id === 1 && !data.error && Object.hasOwn(data, 'result'));
    return data.result;
  }
  check(quantity(await rpc('eth_chainId')) === BigInt(id));
  const tx = await rpc('eth_getTransactionByHash', hash);
  if (tx === null) return 'Unknown to this node';
  check(tx.hash.toLowerCase() === hash);
  if (tx.blockNumber === null && tx.blockHash === null) return 'Pending at this node';
  const receipt = await rpc('eth_getTransactionReceipt', hash);
  if (receipt === null) return 'Awaiting receipt';
  const height = quantity(receipt.blockNumber);
  check(receipt.transactionHash.toLowerCase() === hash && hexHash.test(receipt.blockHash) &&
    receipt.blockHash === tx.blockHash && quantity(tx.blockNumber) === height);
  const tip = quantity(await rpc('eth_blockNumber'));
  let finality = 'unknown';
  try {
    const block = await rpc('eth_getBlockByNumber', 'finalized', false);
    const finalized = quantity(block.number);
    check(hexHash.test(block.hash) && finalized <= tip);
    finality = finalized >= height ? 'finalized' : 'pending';
  } catch { /* Some networks do not expose a finalized block. */ }
  const block = await rpc('eth_getBlockByNumber', receipt.blockNumber, false);
  check(tip >= height && block.hash === receipt.blockHash && quantity(block.number) === height &&
    block.transactions.some(value => value.toLowerCase() === hash));
  const execution = receipt.status === '0x1' ? 'success' : receipt.status === '0x0' ? 'reverted' : 'unknown';
  return included(height, tip, execution, finality);
}
function included(height, tip, execution, finality) {
  check(tip >= height);
  return 'Block ' + height + ' | confirmations ' + (tip - height + 1n) +
    ' | execution ' + execution + ' | finality ' + finality;
}
async function bitcoin(hash) {
  const base = 'https://blockstream.info/api/';
  const tx = await (await request(base + 'tx/' + hash)).json();
  check(tx.txid === hash);
  if (tx.status.confirmed === false) return 'Unconfirmed at this provider';
  const height = tx.status.block_height;
  check(tx.status.confirmed === true && Number.isSafeInteger(height) && height >= 0);
  const tip = (await (await request(base + 'blocks/tip/height')).text()).trim();
  const block = (await (await request(base + 'block-height/' + height)).text()).trim();
  check(/^\d+$/.test(tip) && rawHash.test(block) && block === tx.status.block_hash);
  return included(BigInt(height), BigInt(tip), 'included', 'probabilistic');
}
async function tron(hash) {
  const query = async (path, body) => (await request('https://api.trongrid.io/' + path, body)).json();
  const tx = await query('wallet/gettransactioninfobyid', {value:hash});
  if (!Object.keys(tx).length) return 'No inclusion reported (pending or unknown)';
  check(tx.id === hash && Number.isSafeInteger(tx.blockNumber) && tx.blockNumber >= 0);
  const latest = await query('wallet/getnowblock', {});
  const tip = latest.block_header.raw_data.number;
  check(Number.isSafeInteger(tip));
  const solid = await query('walletsolidity/gettransactioninfobyid', {value:hash});
  const confirmed = solid.id === hash && solid.blockNumber === tx.blockNumber;
  const execution = tx.result === 'FAILED' ? 'failed' :
    tx.receipt?.result === 'SUCCESS' ? 'success' : 'unknown';
  return included(BigInt(tx.blockNumber), BigInt(tip), execution, confirmed ? 'solidified' : 'unverified');
}
async function monitor(args) {
  const [network, input, flag] = args;
  const isEvm = Object.hasOwn(networks, network);
  if (args.length < 2 || args.length > 3 || (flag !== undefined && flag !== '--watch') ||
      !(isEvm || network === 'bitcoin' || network === 'tron') ||
      !(isEvm ? hexHash : rawHash).test(input)) {
    console.error('Usage: u7 tx <ethereum|avalanche|bitcoin|tron|optimism|bsc|polygon|arbitrum|base> <hash> [--watch]');
    return 1;
  }
  const hash = input.toLowerCase();
  do {
    const result = isEvm ? await evm(network, hash) :
      network === 'bitcoin' ? await bitcoin(hash) : await tron(hash);
    console.log(new Date().toISOString(), network, result);
    if (!flag || /finality (finalized|solidified)$/.test(result)) return 0;
    await new Promise(resolve => setTimeout(resolve, network === 'bitcoin' ? 60000 : 15000));
  } while (true);
}

const usage = `u7 status | doctor | open | banking
u7 dashboard | assets | wallets | circle | history
u7 local dashboard | assets | wallets | circle
u7 watch ADDRESS | import FILE | resume HASH
u7 tx NETWORK HASH [--watch]
u7 send   Open the authenticated Termux wallet screen
u7 wallet   Open the authenticated Termux wallet screen
Buy, sell, exchange and off-ramp execution are unavailable in this CLI.`;

function wallet(args) {
  requireTermuxRuntime();
  const child = spawnSync(process.env.PREFIX + '/bin/u7-send', args, {stdio:'inherit'});
  if (child.error) throw child.error;
  return child.status ?? 3;
}

async function main() {
  const [action = 'status', ...args] = process.argv.slice(2);
  if (action === 'tx') return monitor(args);
  if (!args.length) {
    if (['help','--help','-h'].includes(action)) { console.log(usage); return 0; }
    if (action === 'doctor') return wallet(['--status']);
    if (action === 'send' || action === 'wallet') return wallet([]);
    if (['dashboard','assets','wallets','circle','history'].includes(action)) return wallet(['--' + action]);
  }
  if (args.length === 1 && args[0]) {
    if (action === 'local' && ['dashboard','assets','wallets','circle'].includes(args[0]))
      return wallet(['--local', '--' + args[0]]);
    if (['watch','import','resume'].includes(action)) return wallet(['--' + action, args[0]]);
  }
  if (args.length || !['status', 'open', 'banking'].includes(action)) {
    console.error(usage);
    return 1;
  }
  const health = await read('/api/healthz');
  if (health.service !== 'unified7' || health.status !== 'alive' ||
      health.financialReady !== true || ['studio', 'recovery'].includes(health.mode)) {
    const mode = ['studio','recovery'].includes(health.mode) ? health.mode : 'unconfirmed';
    console.error('Hosted financial services unavailable. Mode:', mode);
    console.error('Run u7 doctor for local checks or u7 help for standalone commands.');
    return 2;
  }
  const readiness = await read('/api/runtime-readiness');
  if (readiness.isReady !== true || readiness.status !== 'ready' || readiness.process !== 'alive') {
    console.error('Stopped. Server readiness checks have not passed.');
    return 2;
  }
  console.log('Server checks passed. Sign in to verify your account, signer and spendable funds.');
  if (action !== 'status') {
    execFileSync('termux-open-url', [origin + (action === 'banking' ? '/#/banking' : '/')]);
  }
  return 0;
}
try {
  process.exitCode = await main();
} catch {
  console.error('Stopped. Check network access, server availability and Termux tools.');
  process.exitCode = 3;
}
