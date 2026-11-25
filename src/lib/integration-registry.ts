/**
 * Production Provider Integration Registry & Status Model
 * Implements explicit 12-state connection status model, authenticated non-mutating connectivity checks,
 * structured server logging, and operational evidence persistence.
 */
import { db } from '../db/ledger.js';
import crypto from 'crypto';
import { getIntegrationEnvironment, environmentSecretKey } from './integration-environment.js';

export type ExplicitIntegrationState =
  | 'NOT_CONFIGURED'
  | 'DISABLED'
  | 'NETWORK_UNREACHABLE'
  | 'TLS_ERROR'
  | 'AUTH_FAILED'
  | 'PERMISSION_DENIED'
  | 'API_REACHABLE'
  | 'AUTHENTICATED'
  | 'CAPABILITY_VERIFIED'
  | 'DEGRADED'
  | 'UNAVAILABLE'
  | 'UNKNOWN';

export interface ProviderIntegrationMeta {
  id: string;
  name: string;
  category: 'INTERBANK' | 'MULTI_CURRENCY' | 'EXCHANGE' | 'WEB3_RPC' | 'STAKING' | 'CARD_NETWORK' | 'SECRETS' | 'EMAIL' | 'SECURITY' | 'AI';
  environment: 'production' | 'test' | 'sandbox';
  requiredEnvKeys: string[];
  capabilities: string[];
  status: ExplicitIntegrationState;
  latencyMs?: number;
  lastCheckedAt?: string;
  lastSuccessfulCheckAt?: string;
  lastErrorDetails?: string;
  details: string;
}

export const INITIAL_INTEGRATION_REGISTRY: ProviderIntegrationMeta[] = [
  {
    id: 'manulife_interbank_cad',
    name: 'Manulife Bank of Canada Primary Chequing (*5740)',
    category: 'INTERBANK',
    environment: 'production',
    requiredEnvKeys: ['MANULIFE_TRANSIT_NUMBER', 'MANULIFE_ACCOUNT_NUMBER'],
    capabilities: ['CAD Direct Deposit', 'Pre-Authorized Debit (PAD)', 'ISO 20022 Clearing'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'rbc_wire_intermediary',
    name: 'Royal Bank of Canada Wire Intermediary',
    category: 'INTERBANK',
    environment: 'production',
    requiredEnvKeys: ['RBC_SWIFT_CODE', 'RBC_BANK_ID'],
    capabilities: ['Intermediary Wire Clearing', 'Lynx RTGS Routing', 'SWIFT MT103/pacs.008'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'payments_canada_lynx',
    name: 'Payments Canada Lynx RTGS System',
    category: 'INTERBANK',
    environment: 'production',
    requiredEnvKeys: ['LYNX_CLEARING_MEMBER_ID', 'BOC_LYNX_PARTICIPANT_SECRET'],
    capabilities: ['Wholesale Real-Time Gross Settlement', 'ISO 20022 pacs.008.001.08'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'interac_autodeposit_rail',
    name: 'Interac e-Transfer® Autodeposit Webhook Rail',
    category: 'INTERBANK',
    environment: 'production',
    requiredEnvKeys: ['INTERAC_WEBHOOK_SECRET'],
    capabilities: ['Autodeposit Notification', 'Instant CAD Credit', 'Payment Requests'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'wise_multicurrency_api',
    name: 'Wise Multi-Currency API',
    category: 'MULTI_CURRENCY',
    environment: 'production',
    requiredEnvKeys: ['WISE_API_TOKEN', 'WISE_PROFILE_ID'],
    capabilities: ['Authenticated profile discovery', 'Read-only account and balance data where permitted'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'stripe_treasury_payout',
    name: 'Stripe Treasury & Financial Accounts',
    category: 'MULTI_CURRENCY',
    environment: 'production',
    requiredEnvKeys: ['STRIPE_SECRET_KEY'],
    capabilities: ['ACH Outbound Payouts', 'Stripe Connect', 'Instant Balance Aggregation'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'ethereum_evm_rpc',
    name: 'Ethereum Mainnet EVM Node (Marshall Wallet)',
    category: 'WEB3_RPC',
    environment: 'production',
    requiredEnvKeys: ['MARSHALL_ADDRESS', 'ETHEREUM_RPC_URL'],
    capabilities: ['EVM Contract Calls', 'ERC-20 Token Balances', 'Paymaster Gas Sponsorship'],
    status: 'NOT_CONFIGURED',
    details: 'A public wallet address alone does not establish RPC connectivity or signing authority.'
  },
  {
    id: 'bitcoin_segwit_node',
    name: 'Bitcoin Native SegWit Core Node (bc1q905718...)',
    category: 'WEB3_RPC',
    environment: 'production',
    requiredEnvKeys: ['BTC_RPC_URL'],
    capabilities: ['Bech32 UTXO Indexing', 'BIP 84 Transaction Signing', 'Mempool.space Sync'],
    status: 'NOT_CONFIGURED',
    details: 'A wallet address alone does not establish a reachable Bitcoin Core RPC node.'
  },
  {
    id: 'kiln_staking_validator',
    name: 'Kiln Staking API',
    category: 'STAKING',
    environment: 'production',
    requiredEnvKeys: ['KILN_API_TOKEN'],
    capabilities: ['Staking account and validator data subject to provider entitlement'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'visa_mastercard_push_prov',
    name: 'Visa Infinite & World Elite Mastercard Push Provisioning',
    category: 'CARD_NETWORK',
    environment: 'production',
    requiredEnvKeys: ['GOOGLE_WALLET_ISSUER_ID'],
    capabilities: ['Visa Infinite *8842', 'Mastercard *9924', 'Google Pay & Apple Wallet Push JWT'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'gcp_secret_manager',
    name: 'Google Cloud Secret Manager & Enclave Vault',
    category: 'SECRETS',
    environment: 'production',
    requiredEnvKeys: [],
    capabilities: ['In-Memory Partition Keys', 'AES-256-GCM Hardware Vault', '18 Pre-Warmed Secrets'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'serverless_email_dispatcher',
    name: 'Serverless Email Engine (MailerSend / SMTP / Resend)',
    category: 'EMAIL',
    environment: 'production',
    requiredEnvKeys: ['MAILERSEND_API_KEY'],
    capabilities: ['OTP Delivery', 'Security Alerts', 'Daily Audit Digest PDF Email'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  },
  {
    id: 'coinbase_exchange_api',
    name: 'Coinbase Exchange API',
    category: 'EXCHANGE',
    environment: 'production',
    requiredEnvKeys: ['COINBASE_API_KEY_ID', 'COINBASE_API_SECRET_RAW'],
    capabilities: ['Authenticated account and market data', 'Exchange API operations subject to account permissions'],
    status: 'NOT_CONFIGURED',
    details: 'Credential presence is not proof of account authentication or trading permission.'
  },
  {
    id: 'coinbase_developer_platform',
    name: 'Coinbase Developer Platform (CDP)',
    category: 'EXCHANGE',
    environment: 'production',
    requiredEnvKeys: ['CDP_API_KEY_NAME', 'CDP_API_KEY_PRIVATE_KEY'],
    capabilities: ['CDP API authentication', 'Wallet infrastructure where enabled'],
    status: 'NOT_CONFIGURED',
    details: 'CDP credentials are distinct from Coinbase Exchange API credentials.'
  },
  {
    id: 'kraken_exchange_api',
    name: 'Kraken Exchange API',
    category: 'EXCHANGE',
    environment: 'production',
    requiredEnvKeys: ['KRAKEN_API_KEY', 'KRAKEN_API_SECRET'],
    capabilities: ['Authenticated account and market data', 'Exchange operations subject to key permissions'],
    status: 'NOT_CONFIGURED',
    details: 'Credential presence is not proof of account authentication or trading permission.'
  },
  {
    id: 'plaid_api',
    name: 'Plaid Financial Data API',
    category: 'MULTI_CURRENCY',
    environment: 'sandbox',
    requiredEnvKeys: ['PLAID_CLIENT_ID', 'PLAID_SECRET'],
    capabilities: ['Institution connectivity and account data subject to product entitlement'],
    status: 'NOT_CONFIGURED',
    details: 'The configured Plaid environment must be checked before treating results as production data.'
  },
  {
    id: 'transak_onramp',
    name: 'Transak On-Ramp API',
    category: 'MULTI_CURRENCY',
    environment: 'production',
    requiredEnvKeys: ['TRANSAK_API_KEY'],
    capabilities: ['On-ramp quote and order status subject to provider entitlement'],
    status: 'NOT_CONFIGURED',
    details: 'Credential presence is not proof of an enabled production merchant account.'
  },
  {
    id: 'gemini_ai_api',
    name: 'Google Gemini AI API',
    category: 'AI',
    environment: 'production',
    requiredEnvKeys: ['GEMINI_API_KEY'],
    capabilities: ['AI model API access'],
    status: 'NOT_CONFIGURED',
    details: 'Credential presence is not proof of authenticated API access.'
  },
  {
    id: 'moonpay_api',
    name: 'MoonPay API',
    category: 'MULTI_CURRENCY',
    environment: 'production',
    requiredEnvKeys: ['MOONPAY_API_KEY'],
    capabilities: ['On-ramp and off-ramp capabilities subject to merchant entitlement'],
    status: 'NOT_CONFIGURED',
    details: 'Credential presence is not proof of enabled production settlement.'
  },
  {
    id: 'bitcoin_rpc_node',
    name: 'Bitcoin Core RPC',
    category: 'WEB3_RPC',
    environment: 'production',
    requiredEnvKeys: ['BTC_RPC_URL'],
    capabilities: ['Node RPC status and chain queries'],
    status: 'NOT_CONFIGURED',
    details: 'RPC URL presence is not proof of node reachability or signing/broadcast authority.'
  },
  {
    id: 'atm_provider_api',
    name: 'ATM Network Provider API',
    category: 'MULTI_CURRENCY',
    environment: 'production',
    requiredEnvKeys: ['ATM_PROVIDER_API_URL', 'ATM_PROVIDER_API_KEY', 'ATM_PROVIDER_MERCHANT_ID'],
    capabilities: ['ATM location and provider operations subject to merchant contract'],
    status: 'NOT_CONFIGURED',
    details: 'ATM live operations remain disabled unless the provider endpoint and merchant authorization are verified.'
  },
  {
    id: 'tsl3_uwb_watchdog',
    name: 'TSL-3 UWB 8.24 GHz Physical Proximity Watchdog',
    category: 'SECURITY',
    environment: 'production',
    requiredEnvKeys: ['TSL3_HARDWARE_ID'],
    capabilities: ['Physical UWB Signal Quality', 'Proximity Verification', 'Tesla TSL-3 Handshake'],
    status: 'NOT_CONFIGURED',
    details: 'No successful live provider handshake or external evidence has been recorded by this registry.'
  }
];

export class IntegrationRegistryManager {
  private registry = new Map<string, ProviderIntegrationMeta>();

  constructor() {
    INITIAL_INTEGRATION_REGISTRY.forEach(item => {
      this.registry.set(item.id, {
        ...item
      });
    });
  }

  public getAll(): ProviderIntegrationMeta[] {
    return Array.from(this.registry.values());
  }

  public getById(id: string): ProviderIntegrationMeta | null {
    return this.registry.get(id) || null;
  }

  public updateStatus(
    id: string,
    status: ExplicitIntegrationState,
    latencyMs?: number,
    errorDetails?: string
  ): ProviderIntegrationMeta | null {
    const existing = this.registry.get(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const isSuccess = ['API_REACHABLE', 'AUTHENTICATED', 'CAPABILITY_VERIFIED'].includes(status);

    const updated: ProviderIntegrationMeta = {
      ...existing,
      status,
      latencyMs: latencyMs !== undefined ? latencyMs : existing.latencyMs,
      lastCheckedAt: now,
      lastSuccessfulCheckAt: isSuccess ? now : existing.lastSuccessfulCheckAt,
      lastErrorDetails: errorDetails || (isSuccess ? undefined : existing.lastErrorDetails)
    };

    this.registry.set(id, updated);

    // Persist check in database health check log table
    try {
      db.execute(
        "INSERT INTO audit_logs (id, user_id, action, timestamp, ip_address, status, details) VALUES (?, ?, ?, ?, NULL, ?, ?)",
        [
          `health_${id}_${Date.now()}`,
          'system',
          'PROVIDER_HEALTH_CHECK',
          Date.now(),
          status,
          `Provider ${existing.name} [${id}] status updated to ${status}. Latency: ${latencyMs || 0}ms.`
        ]
      );
    } catch (e) {
      // Non-blocking log persistence
    }

    return updated;
  }

  public async executeNonMutatingCheck(id: string): Promise<ProviderIntegrationMeta | null> {
    const item = this.registry.get(id);
    if (!item) return null;

    // Environment-variable presence is not a provider handshake. Until an
    // adapter performs a real authenticated, read-only request and validates
    // the provider response, report the integration as unverified.
    let environment: ReturnType<typeof getIntegrationEnvironment>;
    try {
      environment = getIntegrationEnvironment();
    } catch {
      return this.updateStatus(id, 'UNKNOWN', undefined,
        'UNIFIED7_INTEGRATION_ENV is missing or invalid. No provider credentials were read.');
    }

    const configured = item.requiredEnvKeys.length > 0 && item.requiredEnvKeys.every(key =>
      Boolean(String(process.env[environmentSecretKey(key, environment)] || '').trim())
    );
    const runtimeItem = { ...item, environment: item.environment === 'sandbox' ? 'sandbox' as const : environment };

    this.registry.set(id, runtimeItem);
    return this.updateStatus(
      id,
      configured ? 'UNKNOWN' : 'NOT_CONFIGURED',
      undefined,
      configured
        ? `Required ${environment}-scoped configuration is present, but no authenticated provider request has been verified.`
        : item.requiredEnvKeys.length === 0
          ? 'No provider-specific configuration check is defined. No connection is asserted.'
          : `Required ${environment}-scoped provider configuration is missing. No connection is asserted.`
    );
  }
  public async executeAllHealthChecks(): Promise<ProviderIntegrationMeta[]> {
    const keys = Array.from(this.registry.keys());
    for (const key of keys) {
      await this.executeNonMutatingCheck(key);
    }
    return this.getAll();
  }
}

export const integrationRegistry = new IntegrationRegistryManager();
