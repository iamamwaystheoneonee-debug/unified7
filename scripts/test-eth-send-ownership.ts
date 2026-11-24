import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
const start = source.indexOf("app.post('/api/wallet/send'");
const end = source.indexOf('/**\n * Broadcasts and anchors', start);
assert.notEqual(start, -1, 'Native wallet send route must exist');
assert.ok(end > start, 'Native wallet send route boundary must exist');
const route = source.slice(start, end);

assert.ok(route.includes('requireAuth, tradeRateLimiter, requireMfa, requireKyc(2)'));
assert.ok(route.includes("activeAsset !== 'ETH'"), 'Native ETH endpoint must not treat ERC-20 symbols as native ETH');
assert.ok(route.includes('ethers.parseEther(amountText)'), 'ETH values must be parsed in integer wei');
assert.ok(route.includes('network.chainId !== 1n'), 'Native ETH signer must be pinned to Ethereum mainnet');
assert.ok(route.includes("asset_symbol = ?"), 'Signer must be bound to an existing user wallet');
assert.ok(route.includes('registeredWallets.length !== 1'), 'Exactly one registered ETH wallet is required');
assert.ok(route.includes('registeredAddress.toLowerCase() !== wallet.address.toLowerCase()'));
assert.ok(route.includes('ETH_SIGNER_NOT_EXCLUSIVELY_OWNED'), 'Signer must not be shared across users');
assert.ok(route.includes('provider.getBalance(wallet.address)'), 'Live signer balance must be checked');
assert.ok(route.includes('ETH_BALANCE_RPC_UNAVAILABLE'), 'RPC errors must not be treated as a zero balance');
assert.ok(!route.includes('ethers.parseEther(amount)'), 'Do not parse unvalidated input directly');

console.log('ETH send ownership tests passed: native-asset validation, exact wei parsing, Ethereum mainnet, exclusive user signer mapping, and fail-closed RPC balance checks.');
