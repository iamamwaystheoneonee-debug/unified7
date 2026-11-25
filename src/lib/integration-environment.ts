export type IntegrationEnvironment = 'test' | 'production';

export function getIntegrationEnvironment(): IntegrationEnvironment {
  const value = String(process.env.UNIFIED7_INTEGRATION_ENV || '').trim().toLowerCase();
  if (value !== 'test' && value !== 'production') {
    throw new Error('INTEGRATION_ENVIRONMENT_REQUIRED: set UNIFIED7_INTEGRATION_ENV to test or production.');
  }
  return value;
}

export function environmentSecretKey(key: string, environment = getIntegrationEnvironment()): string {
  return `${key}_${environment.toUpperCase()}`;
}

export function getEnvironmentSecret(key: string, environment = getIntegrationEnvironment()): string {
  return String(process.env[environmentSecretKey(key, environment)] || '').trim();
}
