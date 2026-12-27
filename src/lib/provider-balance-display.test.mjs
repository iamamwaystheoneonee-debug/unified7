import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const header = readFileSync(new URL('../components/Header.tsx', import.meta.url), 'utf8');

test('dashboard does not label zero-initialized operational balances as a live net worth', () => {
  const headerUse = app.slice(app.indexOf('<Header'), app.indexOf('/>', app.indexOf('<Header')));
  assert.equal(/portfolioValue=\{netWorth\}/.test(headerUse), false, 'legacy netWorth is not source-verified and cannot be passed to the header');
});
test('Wise header balance cannot be a fixed amount', () => {
  assert.equal(/WISE USD:\s*\$[\d,]+\.\d+/.test(header), false, 'fixed Wise numeric amount is not provider evidence');
});
test('successful public inventory alone cannot authorize a brokerage valuation', () => {
  assert.equal(/unifiedAssetSnapshot\?\.success\s*\?\s*`\$\$\{\(netWorth\s*-\s*liveCashBalance\)/.test(app), false, 'unified snapshot success does not mean the brokerage amount is verified');
});

const { summarizeVerifiedBalances, verifiedWiseUsd } = await import('./provider-balance-display.ts');
const providerRow = (provider, symbol, amount, priceUsd) => ({
  id: `${provider}-${symbol}`, source: 'PROVIDER_API', network: `${provider} spot`, symbol, amount, priceUsd, priceSource: priceUsd ? 'CoinGecko' : null,
  evidence: `${provider.toUpperCase()}_LIVE_BALANCE_API`, addressEvidence: 'AUTHENTICATED_PROVIDER_CONNECTION'
});
const snapshot = (providerStatuses, observations = []) => ({ success: true, scope: 'READ_ONLY_MULTI_SOURCE_ASSET_INVENTORY', providerStatuses, observations });

test('missing providers and public-watch observations are unavailable, never zero or net worth', () => {
  assert.equal(typeof summarizeVerifiedBalances, 'function');
  const result = summarizeVerifiedBalances(snapshot({coinbase:'NOT_CONFIGURED',kraken:'NOT_CONFIGURED'}, [{source:'ONCHAIN_RPC',symbol:'USD',amount:'1000'}]), null);
  assert.equal(result.cashUsd, null);
  assert.equal(result.brokerageUsd, null);
  assert.equal(result.netWorthUsd, null);
});
test('one verified empty provider is a zero subtotal, not all-account net worth', () => {
  const result = summarizeVerifiedBalances(snapshot({coinbase:'LIVE_PROVIDER_RESPONSE',kraken:'NOT_CONFIGURED'}), null);
  assert.equal(result.cashUsd, 0);
  assert.equal(result.brokerageUsd, 0);
  assert.deepEqual(result.brokerageSources, ['Coinbase']);
  assert.equal(result.netWorthUsd, null);
});
test('provider-reported USD and non-USD priced positions are separate from a large watch-only observation', () => {
  const result = summarizeVerifiedBalances(snapshot({coinbase:'LIVE_PROVIDER_RESPONSE',kraken:'LIVE_PROVIDER_RESPONSE'}, [
    providerRow('Coinbase','USD','12.34'), providerRow('Coinbase','ETH','2',3), providerRow('Kraken','USD','2.66'),
    {source:'ONCHAIN_RPC',symbol:'ETH',amount:'999999',priceUsd:900}
  ]), 5);
  assert.equal(result.cashUsd, 20);
  assert.equal(result.brokerageUsd, 6);
  assert.deepEqual(result.cashSources, ['Coinbase','Kraken','Wise']);
  assert.equal(result.netWorthUsd, null);
});
test('nonzero but unpriced provider position is unavailable, not a zero brokerage subtotal', () => {
  const result = summarizeVerifiedBalances(snapshot({coinbase:'LIVE_PROVIDER_RESPONSE'}, [providerRow('Coinbase','ETH','2')]), null);
  assert.equal(result.brokerageUsd, null);
  assert.equal(result.cashUsd, 0);
});
test('Wise is usable only after a genuine live provider response, including a verified zero', () => {
  const response = {success:true,status:'LIVE_PROVIDER_RESPONSE',source:'wise_live_api',usdBalance:0,fetchedAt:new Date().toISOString()};
  assert.equal(verifiedWiseUsd(response), 0);
  assert.equal(verifiedWiseUsd({...response,status:'NOT_CONFIGURED'}), null);
  assert.equal(verifiedWiseUsd({...response,source:'INTERNAL_LEDGER'}), null);
  assert.equal(verifiedWiseUsd({...response,fetchedAt:'2020-01-01T00:00:00Z'}), null);
  assert.equal(verifiedWiseUsd({...response,usdBalance:'0'}), null);
});

test('provider response can be bound to a current cookie-only owner session without accepting stale scopes', async () => {
  const { isCurrentProviderRequest } = await import('./provider-balance-display.ts');
  const owner = {authenticated:true,email:'owner@example.test'};
  assert.equal(typeof isCurrentProviderRequest, 'function');
  assert.equal(isCurrentProviderRequest(owner, owner, undefined, undefined), true);
  assert.equal(isCurrentProviderRequest(owner, owner, 'Bearer OLD', 'Bearer NEW'), false);
  assert.equal(isCurrentProviderRequest(owner, {...owner}, undefined, undefined), false);
  const signedOut = {authenticated:false,email:'owner@example.test'};
  assert.equal(isCurrentProviderRequest(signedOut, signedOut, undefined, undefined), false);
});
