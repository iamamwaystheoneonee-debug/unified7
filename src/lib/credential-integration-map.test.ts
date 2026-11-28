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

  it('catalog inspection returns presence metadata only', () => {
    const catalog = inspectCredentialCatalog({ ALERT_RECIPIENT_EMAIL: 'alerts@example.test' });
    expect(catalog.length).toBe(CREDENTIAL_INTEGRATION_MAP.length);
    expect(catalog.find(item => item.id === 'alerts-and-admin')?.presentKeys).toContain('ALERT_RECIPIENT_EMAIL');
    expect(catalog.every(item => !('values' in item))).toBe(true);
  });
});
