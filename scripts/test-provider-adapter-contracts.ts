import assert from 'node:assert/strict';
import { fetchWiseLiveBalances, getWiseExchangeRate, getWiseTotalCashUSD } from '../src/lib/wise-live-integration.js';
import { getTransakWidgetUrl } from '../src/lib/transak-service.js';
import {
  assertVerifiedAcknowledgement,
  classifyHttpTransport,
  providerEventIdempotencyKey
} from '../src/lib/provider-adapter-contracts.js';
import { INITIAL_INTEGRATION_REGISTRY } from '../src/lib/integration-registry.js';

const valid = {
  rail: 'lynx' as const,
  operation: 'SUBMIT_PAYMENT' as const,
  kind: 'APPLICATION' as const,
  accepted: true,
  final: false,
  cryptographicallyVerified: true as const,
  providerStatusCode: 'ACCEPTED',
  providerEventId: 'evt-2026-0001',
  clientReference: 'UN7-TEST-001',
  observedAt: '2026-11-25T00:00:00.000Z',
  payloadSha256: 'a'.repeat(64)
};

assert.doesNotThrow(() => assertVerifiedAcknowledgement(valid, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}));
assert.throws(() => assertVerifiedAcknowledgement(valid, {
  rail: 'fednow', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /CONTEXT_MISMATCH/);
assert.throws(() => assertVerifiedAcknowledgement({...valid, clientReference: 'OTHER'}, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /REFERENCE_MISMATCH/);
assert.throws(() => assertVerifiedAcknowledgement({...valid, cryptographicallyVerified: false} as any, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /SIGNATURE_NOT_VERIFIED/);
assert.throws(() => assertVerifiedAcknowledgement({...valid, payloadSha256: 'not-a-digest'}, {
  rail: 'lynx', operation: 'SUBMIT_PAYMENT', clientReference: 'UN7-TEST-001'
}), /INVALID_PAYLOAD_DIGEST/);
assert.equal(providerEventIdempotencyKey('interac', 'evt-1'), 'provider-event:interac:evt-1');
assert.throws(() => providerEventIdempotencyKey('interac', ''), /INVALID_PROVIDER_EVENT_ID/);
assert.equal(classifyHttpTransport(202), 'TRANSPORT_ACCEPTED');
assert.equal(classifyHttpTransport(503), 'TRANSPORT_REJECTED');

const registryById = new Map(INITIAL_INTEGRATION_REGISTRY.map(item => [item.id, item]));
assert.equal(registryById.size, 22, 'Provider registry should include the expanded integration inventory');
assert.deepEqual(registryById.get('ethereum_evm_rpc')?.requiredEnvKeys, ['VITE_MARSHALL_ADDRESS', 'VITE_RPC_ETHEREUM'], 'EVM node readiness must include RPC configuration, not only a public wallet address');
assert.deepEqual(registryById.get('bitcoin_segwit_node')?.requiredEnvKeys, ['BTC_RPC_URL'], 'Bitcoin node readiness must check RPC configuration, not only a public address');
assert.ok(!registryById.get('wise_multicurrency_api')?.name.includes('101924589'), 'Wise registry metadata must not hard-code an account profile identifier');
assert.ok(!registryById.get('kiln_staking_validator')?.name.includes('5.65%'), 'Staking registry metadata must not imply a fixed or guaranteed APY');
assert.equal(registryById.get('gemini_ai_api')?.category, 'AI', 'Gemini API credential must be classified as AI, not an exchange account');
assert.equal(registryById.get('coinbase_exchange_api')?.requiredEnvKeys.length, 2, 'Coinbase Exchange credentials must be represented independently');
assert.equal(registryById.get('coinbase_developer_platform')?.requiredEnvKeys.length, 2, 'Coinbase CDP credentials must be represented independently');

console.log('Provider adapter and registry contract tests passed (16 assertions).');

const priorTransakKey = process.env.TRANSAK_API_KEY;
try {
  delete process.env.TRANSAK_API_KEY;
  assert.throws(
    () => getTransakWidgetUrl({ userId: 'test-user', walletAddress: '0x0000000000000000000000000000000000000001' }),
    /TRANSAK_API_KEY_NOT_CONFIGURED/,
    'Transak widget URL must not be generated using a placeholder key'
  );
} finally {
  if (priorTransakKey === undefined) delete process.env.TRANSAK_API_KEY;
  else process.env.TRANSAK_API_KEY = priorTransakKey;
}

const wiseTokenKeys = ['WISE_API_TOKEN', 'WISE_ALL_ACCESS_KEY', 'WISE_PERSONAL_TOKEN', 'WISE_ACCESS_TOKEN'];
const priorWiseTokens = new Map(wiseTokenKeys.map(key => [key, process.env[key]]));
try {
  for (const key of wiseTokenKeys) delete process.env[key];
  assert.deepEqual(await fetchWiseLiveBalances(), [], 'Wise balances must be empty when no provider token is configured; never substitute balances');
  await assert.rejects(
    getWiseTotalCashUSD(),
    /WISE_LIVE_BALANCES_UNAVAILABLE/,
    'Wise total cash must fail closed without live provider data'
  );
  await assert.rejects(
    getWiseExchangeRate('CAD', 'USD'),
    /WISE_API_TOKEN_NOT_CONFIGURED/,
    'Wise FX lookup must fail closed without a provider token'
  );
  await assert.rejects(
    getWiseExchangeRate('invalid', 'USD'),
    /WISE_INVALID_CURRENCY_PAIR/,
    'Wise FX lookup must reject malformed currency pairs'
  );
} finally {
  for (const [key, value] of priorWiseTokens) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

console.log('Wise live-data no-fallback tests passed (4 assertions).');
