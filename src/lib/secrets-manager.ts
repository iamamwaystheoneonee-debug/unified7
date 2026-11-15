import fs from 'fs';
import path from 'path';
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';

const SECRET_IDS = [
  'SOVEREIGN_ENCRYPTION_KEY',
  'JWT_SECRET',
  'SOVEREIGN_ADMIN_EMAILS',
  'SOVEREIGN_DB_ENCRYPTION_KEY',
  'MARSHALL_WALLET_PRIVATE_KEY',
  'PRIMARY_SIGNER_KEY',
  'ETH_SIGNER_PRIVATE_KEY',
  'COINBASE_API_KEY_ID',
  'COINBASE_API_SECRET_RAW',
  'CDP_API_KEY_NAME',
  'CDP_API_KEY_PRIVATE_KEY',
  'KRAKEN_API_KEY',
  'KRAKEN_API_SECRET',
  'WISE_API_TOKEN',
  'WISE_REFRESH_TOKEN',
  'WISE_CLIENT_ID',
  'WISE_CLIENT_SECRET',
  'WISE_PROFILE_ID',
  'WISE_PERSONAL_PROFILE_ID',
  'WISE_BUSINESS_PROFILE_ID',
  'WISE_WEBHOOK_SECRET',
  'WISE_MTLS_CERT',
  'WISE_MTLS_KEY',
  'WISE_WEBHOOK_PUBLIC_KEY_PEM',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_WEBHOOK_SECRET2',
  'STRIPE_FINANCIAL_ACCOUNT_ID',
  'STRIPE_PUBLISHABLE_KEY',
  'PLAID_CLIENT_ID',
  'PLAID_SECRET',
  'PLAID_ENV',
  'MARSHALL_BTC_ADDRESS',
  'BTC_NETWORK',
  'BTC_RPC_URL',
  'BTC_RPC_USER',
  'BTC_RPC_PASSWORD',
  'BTC_SIGNING_WIF',
  'BTC_SOURCE_ADDRESS',
  'BTC_ENABLE_BROADCAST',
  'VITE_RPC_ETHEREUM',
  'ETHEREUM_RPC_URL',
  'INTERAC_WEBHOOK_SECRET',
  'INTERAC_BULK_HMAC_SECRET',
  'BOC_LYNX_PARTICIPANT_SECRET',
  'FEDNOW_MTLS_CERTIFICATE_B64',
  'SWIFT_SAG_PRIVATE_SIGNER_KEY',
  'TRANSAK_API_KEY',
  'KILN_API_TOKEN',
  'ATM_PROVIDER_API_KEY',
  'ATM_PROVIDER_WEBHOOK_SECRET',
  'GOOGLE_WALLET_ISSUER_ID',
  'GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL',
  'GOOGLE_WALLET_PRIVATE_KEY',
  'MAILERSEND_API_KEY',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
  'SMTP_FROM_NAME',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_PHONE_NUMBER',
  'SERVERLESS_EMAIL_API_KEY',
  'ALERT_RECIPIENT_EMAIL',
  'DEALROOM_WEBHOOK_SECRET',
  'NITRO_ENCLAVE_ROLE_ARN',
  'FINTRAC_LVTR_REPORTING_SECRET'
] as const;

export interface SecretMetadata {
  name: string;
  source: 'gcp_secret_manager' | 'environment' | 'unavailable';
  lastRefreshedAt: string | null;
  isConfigured: boolean;
}

type CachedSecret = {
  value: string;
  fetchedAt: number;
  source: Exclude<SecretMetadata['source'], 'unavailable'>;
};

class SovereignSecretsManager {
  private gcpClient: SecretManagerServiceClient | null = null;
  private cache = new Map<string, CachedSecret>();
  private cacheTtlMs = 15 * 60 * 1000;
  private projectId = '';
  private isInitialized = false;
  private lastGcpError = false;

  constructor() {
    this.projectId = this.resolveProjectId();
    this.createClient();
  }

  private resolveProjectId(): string {
    return String(
      process.env.SOVEREIGN_SECRET_MANAGER_PROJECT_ID
      || process.env.GCP_PROJECT_ID
      || process.env.GOOGLE_CLOUD_PROJECT
      || process.env.GCLOUD_PROJECT
      || ''
    ).trim();
  }

  private hasApplicationCredentials(): boolean {
    const credentialsPath = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
    if (credentialsPath) {
      return fs.existsSync(path.resolve(credentialsPath));
    }

    return Boolean(
      process.env.K_SERVICE
      || process.env.GAE_ENV
      || process.env.GOOGLE_CLOUD_RUN_JOB
      || process.env.GCE_METADATA_HOST
    );
  }

  private createClient(): void {
    if (!this.projectId || this.gcpClient || !this.hasApplicationCredentials()) return;
    this.gcpClient = new SecretManagerServiceClient();
  }

  async initializeOnStartup(projectId?: string): Promise<void> {
    if (projectId?.trim()) {
      this.projectId = projectId.trim();
      this.gcpClient = null;
    }
    this.createClient();

    let loadedCount = 0;
    let unavailableCount = 0;
    for (const key of SECRET_IDS) {
      try {
        const value = await this.getSecret(key);
        if (value) {
          loadedCount++;
          process.env[key] = value;
        } else {
          unavailableCount++;
        }
      } catch {
        unavailableCount++;
      }
    }

    this.isInitialized = true;
    console.info(
      `[SECRETS-MANAGER] Startup complete: loaded=${loadedCount}, unavailable=${unavailableCount}, source=${this.gcpClient ? 'gcp_or_environment' : 'environment_only'}.`
    );
  }

  async getSecret(key: string, defaultValue = ''): Promise<string> {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.fetchedAt < this.cacheTtlMs) {
      return cached.value;
    }

    if (this.gcpClient) {
      try {
        const [version] = await this.gcpClient.accessSecretVersion({
          name: `projects/${this.projectId}/secrets/${key}/versions/latest`
        });
        const secretValue = version.payload?.data?.toString('utf8');
        if (secretValue?.length) {
          this.cache.set(key, {
            value: secretValue,
            fetchedAt: Date.now(),
            source: 'gcp_secret_manager'
          });
          this.lastGcpError = false;
          return secretValue;
        }
      } catch {
        this.lastGcpError = true;
        if (process.env.NODE_ENV === 'production') {
          throw new Error(`SECRET_MANAGER_ACCESS_FAILED:${key}`);
        }
      }
    }

    const envValue = process.env[key];
    if (envValue) {
      this.cache.set(key, {
        value: envValue,
        fetchedAt: Date.now(),
        source: 'environment'
      });
      return envValue;
    }

    if (this.lastGcpError && process.env.NODE_ENV === 'production') {
      throw new Error(`SECRET_MANAGER_UNAVAILABLE:${key}`);
    }
    return defaultValue;
  }

  maskSecret(value: string): string {
    return value ? '••••••••' : '';
  }

  async getSecretsInventory(): Promise<SecretMetadata[]> {
    if (!this.isInitialized) {
      await this.initializeOnStartup();
    }

    return SECRET_IDS.map((name) => {
      const cached = this.cache.get(name);
      const envValue = process.env[name];
      return {
        name,
        source: cached?.source || (envValue ? 'environment' : 'unavailable'),
        lastRefreshedAt: cached ? new Date(cached.fetchedAt).toISOString() : null,
        isConfigured: Boolean(cached?.value || envValue)
      };
    });
  }
}

export const secretsManager = new SovereignSecretsManager();
