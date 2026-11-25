import { afterEach, describe, expect, it } from 'vitest';
import { assertProductionDatabaseTls, getEnvironmentWebhookSecret, getIntegrationDatabaseUrl, getIntegrationEnvironment } from './integration-environment.js';

const original = {
  environment: process.env.UNIFIED7_INTEGRATION_ENV,
  testDb: process.env.DATABASE_URL_TEST,
  productionDb: process.env.DATABASE_URL_PRODUCTION,
  genericSecret: process.env.DEMO_WEBHOOK_SECRET,
  testSecret: process.env.DEMO_WEBHOOK_SECRET_TEST,
  productionSecret: process.env.DEMO_WEBHOOK_SECRET_PRODUCTION,
  sslMode: process.env.PGSSLMODE
};

afterEach(() => {
  for (const [key, value] of Object.entries({
    UNIFIED7_INTEGRATION_ENV: original.environment,
    DATABASE_URL_TEST: original.testDb,
    DATABASE_URL_PRODUCTION: original.productionDb,
    DEMO_WEBHOOK_SECRET: original.genericSecret,
    DEMO_WEBHOOK_SECRET_TEST: original.testSecret,
    DEMO_WEBHOOK_SECRET_PRODUCTION: original.productionSecret,
    PGSSLMODE: original.sslMode
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('integration environment isolation', () => {
  it('requires an explicit test or production environment', () => {
    delete process.env.UNIFIED7_INTEGRATION_ENV;
    expect(() => getIntegrationEnvironment()).toThrow(/INTEGRATION_ENVIRONMENT_REQUIRED/);
    process.env.UNIFIED7_INTEGRATION_ENV = 'test';
    expect(getIntegrationEnvironment()).toBe('test');
    process.env.UNIFIED7_INTEGRATION_ENV = 'production';
    expect(getIntegrationEnvironment()).toBe('production');
  });

  it('requires a distinct database variable for the selected environment', () => {
    process.env.UNIFIED7_INTEGRATION_ENV = 'test';
    delete process.env.DATABASE_URL_TEST;
    expect(() => getIntegrationDatabaseUrl()).toThrow(/DATABASE_URL_TEST/);
    process.env.DATABASE_URL_TEST = 'postgres://test-only.invalid/db';
    expect(getIntegrationDatabaseUrl()).toBe('postgres://test-only.invalid/db');
    process.env.UNIFIED7_INTEGRATION_ENV = 'production';
    delete process.env.DATABASE_URL_PRODUCTION;
    expect(() => getIntegrationDatabaseUrl()).toThrow(/DATABASE_URL_PRODUCTION/);
  });

  it('does not fall back to environment-agnostic webhook secrets', () => {
    process.env.UNIFIED7_INTEGRATION_ENV = 'test';
    process.env.DEMO_WEBHOOK_SECRET = 'legacy-shared-secret';
    process.env.DEMO_WEBHOOK_SECRET_TEST = 'test-secret';
    process.env.DEMO_WEBHOOK_SECRET_PRODUCTION = 'production-secret';
    expect(getEnvironmentWebhookSecret('demo')).toBe('test-secret');
    process.env.UNIFIED7_INTEGRATION_ENV = 'production';
    expect(getEnvironmentWebhookSecret('demo')).toBe('production-secret');
    delete process.env.DEMO_WEBHOOK_SECRET_PRODUCTION;
    expect(getEnvironmentWebhookSecret('demo')).toBe('');
  });

  it('rejects disabled TLS in production', () => {
    process.env.UNIFIED7_INTEGRATION_ENV = 'production';
    process.env.PGSSLMODE = 'disable';
    expect(() => assertProductionDatabaseTls()).toThrow(/INTEGRATION_DATABASE_TLS_REQUIRED/);
    process.env.PGSSLMODE = 'require';
    expect(() => assertProductionDatabaseTls()).not.toThrow();
  });
});
