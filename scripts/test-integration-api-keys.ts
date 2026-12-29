import assert from 'node:assert/strict';
import { createIntegrationApiKey, isIntegrationApiKeyActive, normalizeIntegrationApiScopes } from '../src/lib/integration-api-keys.js';

const issued = createIntegrationApiKey();
assert.match(issued.token, /^u7_api_[A-Za-z0-9_-]{43}$/);
assert.match(issued.tokenHash, /^[a-f0-9]{64}$/);
assert.equal(issued.token.includes(issued.tokenHash), false);
assert.notEqual(createIntegrationApiKey().token, issued.token);
const record = { tokenHash: issued.tokenHash, expiresAt: new Date(Date.now() + 60_000).toISOString(), revokedAt: null };
assert.equal(isIntegrationApiKeyActive(record, issued.token), true);
assert.equal(isIntegrationApiKeyActive(record, 'u7_api_invalid'), false);
assert.equal(isIntegrationApiKeyActive({ ...record, revokedAt: new Date().toISOString() }, issued.token), false);
assert.equal(isIntegrationApiKeyActive({ ...record, expiresAt: new Date(Date.now() - 1000).toISOString() }, issued.token), false);
assert.deepEqual(normalizeIntegrationApiScopes(['wallets:read', 'profile:read', 'wallets:read']), ['profile:read', 'wallets:read']);
assert.throws(() => normalizeIntegrationApiScopes(['transfers:write']), /API_SCOPE_NOT_ALLOWED/);
console.log('Integration API key safety tests passed.');
