import { describe, expect, it } from 'vitest';
import {
  CREDENTIAL_INTEGRATION_MAP,
  inspectCredentialIntegration,
  inspectCredentialCatalog,
} from './credential-integration-map.js';

describe('credential integration catalog', () => {
  it('contains unique integration identifiers and maps every key by name only', () => {
    const ids = CREDENTIAL_INTEGRATION_MAP.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CREDENTIAL_INTEGRATION_MAP.length).toBeGreaterThanOrEqual(35);
    expect(CREDENTIAL_INTEGRATION_MAP.every(item => item.envKeys.length > 0)).toBe(true);
  });

  it('reports required-key presence without returning values', () => {
    const item = CREDENTIAL_INTEGRATION_MAP.find(entry => entry.id === 'wise');
    expect(item).toBeDefined();
    const inspected = inspectCredentialIntegration(item!, {
      WISE_API_TOKEN: 'test-secret-value',
      WISE_PROFILE_ID: 'test-profile',
    });
    expect(inspected.configured).toBe(true);
    expect(inspected.presentKeys).toEqual(['WISE_API_TOKEN', 'WISE_PROFILE_ID']);
    expect(inspected).not.toHaveProperty('values');
    expect(JSON.stringify(inspected)).not.toContain('test-secret-value');
  });

  it('marks missing required keys without exposing values', () => {
    const item = CREDENTIAL_INTEGRATION_MAP.find(entry => entry.id === 'stripe');
    const inspected = inspectCredentialIntegration(item!, {
      STRIPE_SECRET_KEY: 'secret',
    });
    expect(inspected.configured).toBe(false);
    expect(inspected.missingRequiredKeys).toContain('STRIPE_WEBHOOK_SECRET');
    expect(JSON.stringify(inspected)).not.toContain('secret');
  });

  it('covers provider configuration families used by the application', () => {
    const byId = new Map(CREDENTIAL_INTEGRATION_MAP.map(item => [item.id, item]));
    expect(byId.get('plaid-connection')?.envKeys).toEqual(
      expect.arrayContaining(['PLAID_CLIENT_ID', 'PLAID_SECRET', 'PLAID_ENV']),
    );
    expect(byId.get('bitcoin-core-runtime-rpc')?.envKeys).toEqual(
      expect.arrayContaining(['BITCOIN_RPC_URL', 'BITCOIN_RPC_USER', 'BITCOIN_RPC_PASSWORD']),
    );
    expect(byId.get('coinbase-cdp')?.envKeys).toEqual(
      expect.arrayContaining(['CDP_API_KEY_NAME', 'CDP_API_KEY_PRIVATE_KEY']),
    );
    expect(byId.get('atm-provider')?.envKeys).toEqual(
      expect.arrayContaining(['ATM_PROVIDER_API_KEY', 'ATM_PROVIDER_WEBHOOK_SECRET']),
    );
    expect(byId.get('chain-rpc')?.envKeys).toEqual(
      expect.arrayContaining(['EVM_RPC_URL_1', 'EVM_RPC_URL_10', 'SOLANA_RPC_URL']),
    );
    expect(byId.get('wire-receipt-seal')?.requiredKeys).toContain('WIRE_RECEIPT_HMAC_SECRET');
  });

  it('treats optional multi-network endpoints as a partial presence group', () => {
    const item = CREDENTIAL_INTEGRATION_MAP.find(entry => entry.id === 'chain-rpc');
    expect(item).toBeDefined();
    const empty = inspectCredentialIntegration(item!, {});
    expect(empty.configured).toBe(false);
    const partial = inspectCredentialIntegration(item!, { EVM_RPC_URL_1: 'https://rpc.example.test' });
    expect(partial.configured).toBe(true);
    expect(partial.missingRequiredKeys).toEqual([]);
    expect(partial.presentKeys).toEqual(['EVM_RPC_URL_1']);
  });

  it('catalog inspection returns presence metadata only', () => {
    const catalog = inspectCredentialCatalog({ ALERT_RECIPIENT_EMAIL: 'alerts@example.test' });
    expect(catalog.length).toBe(CREDENTIAL_INTEGRATION_MAP.length);
    expect(catalog.find(item => item.id === 'alerts-and-admin')?.presentKeys).toContain('ALERT_RECIPIENT_EMAIL');
    expect(catalog.every(item => !('values' in item))).toBe(true);
  });
});
