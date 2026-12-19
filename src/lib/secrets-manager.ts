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
  private projectId: string;
  private isInitialized = false;
  private hasWarnedAboutMissingGcpCredentials = false;

  constructor() {
    this.projectId =
      process.env.SOVEREIGN_SECRET_MANAGER_PROJECT_ID ||
      process.env.GCP_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCLOUD_PROJECT ||
      'sovereign-wealth-hub';
    this.initializeGcpClient();
  }

  /**
   * Uses Google Application Default Credentials. On Render/GCP this can be
   * supplied by workload identity or an attached service account; a local
   * GOOGLE_APPLICATION_CREDENTIALS file is not mandatory.
   */
  private initializeGcpClient(): void {
    const configuredProjectId =
      process.env.SOVEREIGN_SECRET_MANAGER_PROJECT_ID ||
      process.env.GCP_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCLOUD_PROJECT;

    if (configuredProjectId) {
      this.projectId = configuredProjectId;
    }
    if (this.gcpClient || !configuredProjectId) return;

    // Render does not provide Google ADC metadata by default. Do not create a
    // client from project ID alone: that causes unhandled metadata-auth
    // rejections at runtime. Require an explicit credential source, or an
    // explicit opt-in for platforms that really provide attached ADC.
    const credentialsJson =
      process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON ||
      process.env.GCP_SERVICE_ACCOUNT_JSON;
    const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    // Render creates an external-account ADC file when GCP_WORKLOAD_IDENTITY_PROVIDER is set.
    // Treat WIF as an explicit ADC opt-in; never require a long-lived service-account key.
    const useAdc = process.env.GOOGLE_CLOUD_USE_ADC === 'true' ||
      Boolean(process.env.GCP_WORKLOAD_IDENTITY_PROVIDER?.trim());

    if (!credentialsJson && !credentialsPath && !useAdc) {
      if (!this.hasWarnedAboutMissingGcpCredentials) {
        console.warn('[SECRETS-MANAGER] GCP client not initialized: no explicit credential source configured.');
        this.hasWarnedAboutMissingGcpCredentials = true;
      }
      return;
    }

    try {
      if (credentialsJson) {
        const credentials = JSON.parse(credentialsJson);
        this.gcpClient = new SecretManagerServiceClient({
          projectId: configuredProjectId,
          credentials
        });
      } else if (credentialsPath) {
        this.gcpClient = new SecretManagerServiceClient({
          projectId: configuredProjectId,
          keyFilename: credentialsPath
        });
      } else if (useAdc) {
        this.gcpClient = new SecretManagerServiceClient({ projectId: configuredProjectId });
      }
    } catch (err: any) {
      console.warn('[SECRETS-MANAGER] GCP Secret Manager client initialization notice:', err?.message || err);
    }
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
      'COINBASE_READONLY_API_KEY_ID',
      'COINBASE_READONLY_API_SECRET_RAW',
      'COINBASE_API_KEY_ID',
      'COINBASE_API_SECRET_RAW',
      'CDP_API_KEY_NAME',
      'CDP_API_KEY_PRIVATE_KEY',
      'COINBASE_OWNER_USER_ID',
      'COINBASE_OWNER_EMAIL',
      'KRAKEN_OWNER_USER_ID',
      'KRAKEN_OWNER_EMAIL',
      'CIRCLE_OWNER_USER_ID',
      'CIRCLE_OWNER_EMAIL',
      'SOVEREIGN_OWNER_USER_ID',
      'SOVEREIGN_OWNER_EMAIL',
      'KRAKEN_READONLY_API_KEY',
      'KRAKEN_READONLY_API_SECRET',
      'CIRCLE_PRODUCTION_API_KEY',
      'CIRCLE_PRODUCTION_WALLET_ID',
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
      'RUNNER_CONTROL_TOKEN',
      'RUNNER_GITHUB_TOKEN'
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

    // Re-check project configuration because server bootstrap may resolve it
    // from firebase-applet-config.json after this singleton was constructed.
    this.initializeGcpClient();

    // 1. Try GCP Secret Manager using ADC if initialized
    if (this.gcpClient && this.projectId) {
      try {
        const name = `projects/${this.projectId}/secrets/${key}/versions/latest`;
        const [version] = await this.gcpClient.accessSecretVersion({ name });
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
    // Never reveal prefixes or suffixes: even partial credential disclosure is sensitive.
    return val && val.length > 0 ? '••••••••' : 'NOT_CONFIGURED';
  }

  /**
   * Returns list of configured production secret keys, their sources, and masked previews.
   */
  async getSecretsInventory(): Promise<SecretMetadata[]> {
    await this.initializeOnStartup();

    const knownKeys = [
      'SOVEREIGN_ENCRYPTION_KEY',
      'JWT_SECRET',
      'SOVEREIGN_ADMIN_EMAILS',
      'SOVEREIGN_DB_ENCRYPTION_KEY',
      'MARSHALL_WALLET_PRIVATE_KEY',
      'MAILERSEND_API_KEY',
      'SMTP_PASS',
      'WISE_API_TOKEN',
      'COINBASE_READONLY_API_KEY_ID',
      'COINBASE_READONLY_API_SECRET_RAW',
      'COINBASE_API_KEY_ID',
      'COINBASE_API_SECRET_RAW',
      'CDP_API_KEY_NAME',
      'CDP_API_KEY_PRIVATE_KEY',
      'COINBASE_OWNER_USER_ID',
      'COINBASE_OWNER_EMAIL',
      'KRAKEN_OWNER_USER_ID',
      'KRAKEN_OWNER_EMAIL',
      'CIRCLE_OWNER_USER_ID',
      'CIRCLE_OWNER_EMAIL',
      'SOVEREIGN_OWNER_USER_ID',
      'SOVEREIGN_OWNER_EMAIL',
      'KRAKEN_READONLY_API_KEY',
      'KRAKEN_READONLY_API_SECRET',
      'CIRCLE_PRODUCTION_API_KEY',
      'CIRCLE_PRODUCTION_WALLET_ID',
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
      'RUNNER_CONTROL_TOKEN',
      'RUNNER_GITHUB_TOKEN'
    ];

    const inventory: SecretMetadata[] = [];
    for (const key of knownKeys) {
      const val = await this.getSecret(key);
      const cached = this.cache.get(key);
      inventory.push({
        name: key,
        source: cached?.source || (val ? 'environment' : 'missing'),
        lastRefreshedAt: cached?.fetchedAt ? new Date(cached.fetchedAt).toISOString() : 'Unknown',
        isMasked: Boolean(val && val.length > 0),
        valuePreview: val ? this.maskSecret(val) : 'NOT_CONFIGURED'
      });
    }

    return inventory;
  }
}

export const secretsManager = new SovereignSecretsManager();
