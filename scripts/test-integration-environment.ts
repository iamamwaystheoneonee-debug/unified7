import assert from 'node:assert/strict';
import { environmentSecretKey, getIntegrationEnvironment, getEnvironmentSecret } from '../src/lib/integration-environment.js';

const previous = {
  env: process.env.UNIFIED7_INTEGRATION_ENV,
  test: process.env.PROVIDER_TOKEN_TEST,
  production: process.env.PROVIDER_TOKEN_PRODUCTION,
  generic: process.env.PROVIDER_TOKEN
};

try {
  delete process.env.UNIFIED7_INTEGRATION_ENV;
  assert.throws(() => getIntegrationEnvironment(), /INTEGRATION_ENVIRONMENT_REQUIRED/);

  process.env.UNIFIED7_INTEGRATION_ENV = 'test';
  process.env.PROVIDER_TOKEN_TEST = 'test-only';
  process.env.PROVIDER_TOKEN_PRODUCTION = 'production-only';
  process.env.PROVIDER_TOKEN = 'unsafe-generic';
  assert.equal(getIntegrationEnvironment(), 'test');
  assert.equal(environmentSecretKey('PROVIDER_TOKEN'), 'PROVIDER_TOKEN_TEST');
  assert.equal(getEnvironmentSecret('PROVIDER_TOKEN'), 'test-only');

  process.env.UNIFIED7_INTEGRATION_ENV = 'production';
  assert.equal(environmentSecretKey('PROVIDER_TOKEN'), 'PROVIDER_TOKEN_PRODUCTION');
  assert.equal(getEnvironmentSecret('PROVIDER_TOKEN'), 'production-only');

  delete process.env.PROVIDER_TOKEN_PRODUCTION;
  assert.equal(getEnvironmentSecret('PROVIDER_TOKEN'), '');
  console.log('Integration environment isolation checks passed.');
} finally {
  for (const [key, value] of Object.entries({
    UNIFIED7_INTEGRATION_ENV: previous.env,
    PROVIDER_TOKEN_TEST: previous.test,
    PROVIDER_TOKEN_PRODUCTION: previous.production,
    PROVIDER_TOKEN: previous.generic
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
