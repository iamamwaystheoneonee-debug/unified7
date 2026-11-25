/**
 * Sovereign Secrets Manager
 * Loads configured secrets from Google Cloud Secret Manager or environment variables.
 * In-memory overrides are process-local and are not durable secret storage.
 */
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';

export interface SecretMetadata {
  name: string;
  source: 'gcp_secret_manager' | 'local_encrypted_vault' | 'environment' | 'missing';
  lastRefreshedAt: string;
  isMasked: boolean;
  valuePreview?: string;
}

class SovereignSecretsManager {
  private gcpClient: SecretManagerServiceClient | null = null;
  private cache = new Map<string, { value: string; fetchedAt: number; source: SecretMetadata['source'] }>();
  private cacheTtlMs = 15 * 60 * 1000; // 15 minute TTL
  private isInitialized = false;

  constructor() {
    // Client creation is lazy because the canonical project ID may be resolved
    // from the existing Firebase applet config during server bootstrap. The
    // Google client uses Application Default Credentials, including workload
    // identity; no credential JSON file is required.
  }

  private getProjectId(): string | undefined {
    const projectId = [
      process.env.SOVEREIGN_SECRET_MANAGER_PROJECT_ID,
      process.env.GCP_PROJECT_ID,
      process.env.GOOGLE_CLOUD_PROJECT,
      process.env.GCLOUD_PROJECT
    ].find(value => typeof value === 'string' && value.trim().length > 0);
    return projectId?.trim();
  }

  private getGcpClient(): SecretManagerServiceClient | null {
    const projectId = this.getProjectId();
    if (!projectId) return null;
    if (!this.gcpClient) {
      try {
        this.gcpClient = new SecretManagerServiceClient();
      } catch (err: any) {
        console.warn('[SECRETS-MANAGER] GCP Secret Manager client initialization notice:', err?.message || err);
      }
    }
    return this.gcpClient;
  }

  /**
   * Loads configured operational secrets into the process cache on server startup.
   */
  async initializeOnStartup(): Promise<void> {
    if (this.isInitialized) return;

    const knownKeys = [
      'SOVEREIGN_ENCRYPTION_KEY',
      'JWT_SECRET',
      'SOVEREIGN_ADMIN_EMAILS',
      'SOVEREIGN_DB_ENCRYPTION_KEY',
      'MARSHALL_WALLET_PRIVATE_KEY',
      'MAILERSEND_API_KEY',
      'SMTP_PASS',
      'WISE_API_TOKEN',
      'WISE_PROFILE_ID',
      'WISE_CLIENT_ID',
      'WISE_CLIENT_SECRET',
      'STRIPE_SECRET_KEY',
      'TWILIO_AUTH_TOKEN',
      'PLAID_SECRET',
      'FEDNOW_MTLS_CERTIFICATE_B64',
      'BOC_LYNX_PARTICIPANT_SECRET',
      'SWIFT_SAG_PRIVATE_SIGNER_KEY',
      'INTERAC_BULK_HMAC_SECRET',
      'FIPS_HSM_PARTITION_PIN',
      'TAPROOT_MUSIG2_MASTER_XPRV',
      'SERVERLESS_EMAIL_API_KEY',
      'DEALROOM_WEBHOOK_SECRET',
      'NITRO_ENCLAVE_ROLE_ARN',
      'FINTRAC_LVTR_REPORTING_SECRET',
      'WIRE_RECEIPT_HMAC_SECRET',
      'STRIPE_WEBHOOK_SECRET',
      'COINBASE_API_KEY_ID',
      'COINBASE_API_SECRET_RAW',
      'CDP_API_KEY_NAME',
      'CDP_API_KEY_PRIVATE_KEY',
      'KRAKEN_API_KEY',
      'KRAKEN_API_SECRET',
      'PLAID_CLIENT_ID',
      'TRANSAK_API_KEY',
      'GEMINI_API_KEY',
      'MOONPAY_API_KEY',
      'KILN_API_TOKEN',
      'ATM_PROVIDER_API_KEY',
      'ATM_PROVIDER_WEBHOOK_SECRET',
      'BTC_RPC_URL',
      'BTC_RPC_USER',
      'BTC_RPC_PASSWORD',
      'BTC_SIGNING_WIF',
      'INTERAC_WEBHOOK_SECRET',
      'SOVEREIGN_ENCRYPTION_KEY',
      'SOVEREIGN_ADMIN_EMAILS',
      'SMTP_HOST',
      'SMTP_USER',
      'WISE_PROFILE_NAME',
      'TWILIO_ACCOUNT_SID',
      'GOOGLE_WALLET_ISSUER_ID',
      'TSL3_HARDWARE_ID',
      'ATM_PROVIDER_API_URL',
      'ATM_PROVIDER_MERCHANT_ID',
      'VITE_RPC_ETHEREUM',
      'VITE_TRANSAK_API_KEY',
      'JWT_SECRET'
    ];

    let loadedCount = 0;
    for (const key of knownKeys) {
      const val = await this.getSecret(key);
      if (val) {
        loadedCount++;
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }

    this.isInitialized = true;
    console.log(`[SECRETS-MANAGER] Startup initialization complete. Loaded ${loadedCount}/${knownKeys.length} configured operational secrets.`);
  }

  /**
   * Retrieves a secret only from configured GCP Secret Manager or environment variables.
   * Missing secrets remain missing; no synthetic credentials are generated.
   */
  async getSecret(key: string, defaultValue = ''): Promise<string> {
    const cached = this.cache.get(key);
    if (cached && (Date.now() - cached.fetchedAt) < this.cacheTtlMs) {
      return cached.value;
    }

    // 1. Try GCP Secret Manager if initialized
    const projectId = this.getProjectId();
    const gcpClient = this.getGcpClient();
    if (gcpClient && projectId) {
      try {
        const name = `projects/${projectId}/secrets/${key}/versions/latest`;
        const [version] = await gcpClient.accessSecretVersion({ name });
        const secretValue = version.payload?.data?.toString();
        if (secretValue) {
          this.cache.set(key, { value: secretValue, fetchedAt: Date.now(), source: 'gcp_secret_manager' });
          return secretValue;
        }
      } catch {
        // Continue to environment lookup; missing secrets remain missing
      }
    }

    // 2. Try Environment variables
    const envVal = process.env[key];
    if (envVal) {
      this.cache.set(key, { value: envVal, fetchedAt: Date.now(), source: 'environment' });
      return envVal;
    }

    return defaultValue;
  }

  /**
   * Manually sets or overrides a secret in the in-memory cache and environment.
   */
  setSecretInMemory(key: string, value: string): void {
    this.cache.set(key, { value, fetchedAt: Date.now(), source: 'local_encrypted_vault' });
    process.env[key] = value;
  }

  /**
   * Mask sensitive keys for secure UI/API output.
   */
  maskSecret(val: string): string {
    // Never reveal prefixes or suffixes of production credentials in UI/API metadata.
    return val ? '••••••••' : 'NOT_CONFIGURED';
  }

  /**
   * Returns list of configured production secret keys, their sources, and masked previews.
   */
  async getSecretsInventory(): Promise<SecretMetadata[]> {
    await this.initializeOnStartup();

    const knownKeys = [
      'SOVEREIGN_DB_ENCRYPTION_KEY',
      'MARSHALL_WALLET_PRIVATE_KEY',
      'MAILERSEND_API_KEY',
      'SMTP_PASS',
      'WISE_API_TOKEN',
      'WISE_PROFILE_ID',
      'WISE_CLIENT_ID',
      'WISE_CLIENT_SECRET',
      'STRIPE_SECRET_KEY',
      'TWILIO_AUTH_TOKEN',
      'PLAID_SECRET',
      'FEDNOW_MTLS_CERTIFICATE_B64',
      'BOC_LYNX_PARTICIPANT_SECRET',
      'SWIFT_SAG_PRIVATE_SIGNER_KEY',
      'INTERAC_BULK_HMAC_SECRET',
      'FIPS_HSM_PARTITION_PIN',
      'TAPROOT_MUSIG2_MASTER_XPRV',
      'SERVERLESS_EMAIL_API_KEY',
      'DEALROOM_WEBHOOK_SECRET',
      'NITRO_ENCLAVE_ROLE_ARN',
      'FINTRAC_LVTR_REPORTING_SECRET',
      'WIRE_RECEIPT_HMAC_SECRET',
      'STRIPE_WEBHOOK_SECRET',
      'COINBASE_API_KEY_ID',
      'COINBASE_API_SECRET_RAW',
      'CDP_API_KEY_NAME',
      'CDP_API_KEY_PRIVATE_KEY',
      'KRAKEN_API_KEY',
      'KRAKEN_API_SECRET',
      'PLAID_CLIENT_ID',
      'TRANSAK_API_KEY',
      'GEMINI_API_KEY',
      'MOONPAY_API_KEY',
      'KILN_API_TOKEN',
      'ATM_PROVIDER_API_KEY',
      'ATM_PROVIDER_WEBHOOK_SECRET',
      'BTC_RPC_URL',
      'BTC_RPC_USER',
      'BTC_RPC_PASSWORD',
      'BTC_SIGNING_WIF',
      'INTERAC_WEBHOOK_SECRET',
      'SOVEREIGN_ENCRYPTION_KEY',
      'JWT_SECRET',
      'SOVEREIGN_ADMIN_EMAILS',
      'SMTP_HOST',
      'SMTP_USER',
      'WISE_PROFILE_NAME',
      'TWILIO_ACCOUNT_SID',
      'GOOGLE_WALLET_ISSUER_ID',
      'TSL3_HARDWARE_ID',
      'ATM_PROVIDER_API_URL',
      'ATM_PROVIDER_MERCHANT_ID',
      'VITE_RPC_ETHEREUM',
      'VITE_TRANSAK_API_KEY'
    ];

    const inventory: SecretMetadata[] = [];
    for (const key of knownKeys) {
      const val = await this.getSecret(key);
      const cached = this.cache.get(key);
      inventory.push({
        name: key,
        source: cached?.source || (val ? 'environment' : 'missing'),
        lastRefreshedAt: new Date(cached?.fetchedAt || Date.now()).toISOString(),
        isMasked: Boolean(val && val.length > 0),
        valuePreview: val ? 'CONFIGURED_MASKED' : 'NOT_CONFIGURED'
      });
    }

    return inventory;
  }
}

export const secretsManager = new SovereignSecretsManager();
