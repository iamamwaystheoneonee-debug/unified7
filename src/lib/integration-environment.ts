export type IntegrationEnvironment = 'test' | 'production';

export function getIntegrationEnvironment(): IntegrationEnvironment {
  const value = String(process.env.UNIFIED7_INTEGRATION_ENV || '').trim().toLowerCase();
  if (value !== 'test' && value !== 'production') {
    throw new Error('INTEGRATION_ENVIRONMENT_REQUIRED: set UNIFIED7_INTEGRATION_ENV to test or production.');
  }
  return value;
}

export function getIntegrationDatabaseUrl(): string {
  const environment = getIntegrationEnvironment();
  const key = environment === 'test' ? 'DATABASE_URL_TEST' : 'DATABASE_URL_PRODUCTION';
  const value = String(process.env[key] || '').trim();
  if (!value) throw new Error(`INTEGRATION_DATABASE_UNAVAILABLE: ${key} is required for the ${environment} environment.`);
  return value;
}

export function getEnvironmentWebhookSecret(provider: string): string {
  const environment = getIntegrationEnvironment();
  const normalized = provider.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const key = `${normalized}_WEBHOOK_SECRET_${environment.toUpperCase()}`;
  return String(process.env[key] || '').trim();
}

export function assertProductionDatabaseTls(): void {
  if (getIntegrationEnvironment() === 'production' && process.env.PGSSLMODE === 'disable') {
    throw new Error('INTEGRATION_DATABASE_TLS_REQUIRED: production database TLS cannot be disabled.');
  }
}
