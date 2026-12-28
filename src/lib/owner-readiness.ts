/**
 * Fixed references already used by the existing app, provider adapters or
 * deployment configuration. Presence does not authenticate a provider.
 * Do not add arbitrary environment enumeration or shared credential retrieval.
 */
export const OPERATIONAL_CREDENTIAL_GROUPS = {
  'Core and database': ['SOVEREIGN_ENCRYPTION_KEY','SOVEREIGN_DB_ENCRYPTION_KEY','JWT_SECRET','DATABASE_URL','SOVEREIGN_OWNER_USER_ID','SOVEREIGN_OWNER_EMAIL'],
  'Coinbase': ['COINBASE_READONLY_API_KEY_ID','COINBASE_READONLY_API_SECRET_RAW','COINBASE_API_KEY_ID','COINBASE_API_SECRET_RAW','CDP_API_KEY_NAME','CDP_API_KEY_PRIVATE_KEY'],
  'Kraken': ['KRAKEN_READONLY_API_KEY','KRAKEN_READONLY_API_SECRET','KRAKEN_API_KEY','KRAKEN_API_SECRET'],
  'Circle production': ['CIRCLE_PRODUCTION_API_KEY','CIRCLE_PRODUCTION_WALLET_ID','CIRCLE_OWNER_USER_ID','CIRCLE_OWNER_EMAIL'],
  'Wise and Stripe': ['WISE_API_TOKEN','WISE_PROFILE_ID','WISE_OWNER_USER_ID','WISE_OWNER_EMAIL','WISE_MTLS_CERT_PATH','WISE_MTLS_KEY_PATH','STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_WEBHOOK_SECRET2','STRIPE_FINANCIAL_ACCOUNT_ID'],
  'Banking and settlement': ['PLAID_CLIENT_ID','PLAID_SECRET','FEDNOW_MTLS_CERTIFICATE_B64','BOC_LYNX_PARTICIPANT_SECRET','INTERAC_BULK_HMAC_SECRET','WIRE_RECEIPT_HMAC_SECRET','ATM_PROVIDER_API_KEY','ATM_PROVIDER_MERCHANT_ID','ATM_PROVIDER_WEBHOOK_SECRET','LEDGER_API_KEY','TRANSAK_API_KEY'],
  'Blockchain and pricing': ['EVM_RPC_URL_1','EVM_RPC_URL_10','EVM_RPC_URL_56','EVM_RPC_URL_137','EVM_RPC_URL_42161','EVM_RPC_URL_8453','EVM_RPC_URL_43114','SOLANA_RPC_URL','BTC_RPC_URL','COINGECKO_API_KEY'],
  'GitHub and deployment': ['RUNNER_GITHUB_TOKEN','GITHUB_TOKEN','RENDER_API_KEY','RENDER_SERVICE_ID','RENDER_DEPLOY_HOOK_URL','RENDER_DEPLOY_HOOK_KEY','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ZONE_ID','RUNNER_CONTROL_TOKEN'],
  'AI, identity and communications': ['GEMINI_API_KEY','GOOGLE_CLIENT_ID','MAILERSEND_API_KEY','SMTP_USER','SMTP_PASS','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','SERVERLESS_EMAIL_API_KEY','DEALROOM_WEBHOOK_SECRET','FINTRAC_LVTR_REPORTING_SECRET','NITRO_ENCLAVE_ROLE_ARN']
} as const;

// Signing/custody, bootstrap and development credentials stay in their
// existing dedicated flows; they are not accessed by the reconciliation.
const CUSTODY_ONLY = new Set([
  'MARSHALL_WALLET_PRIVATE_KEY','SOVEREIGN_MNEMONIC','BTC_SIGNING_WIF',
  'TAPROOT_MUSIG2_MASTER_XPRV','SWIFT_SAG_PRIVATE_SIGNER_KEY','FIPS_HSM_PARTITION_PIN',
  'U7_TRUST_SIGNING_PRIVATE_KEY_BASE64','BOOTSTRAP_ADMIN_PASSWORD',
  'BOOTSTRAP_ADMIN_TOTP_SECRET','SOVEREIGN_DEV_SECRET_SEED'
]);

export function operationalCredentialReferences(catalog: readonly string[]) {
  return [...new Set([...catalog, ...Object.values(OPERATIONAL_CREDENTIAL_GROUPS).flat()])]
    .filter(key => !CUSTODY_ONLY.has(key));
}

/**
 * Read-only projection of existing configuration. This never reads from a
 * secret provider, exports credentials, authorizes an operation, or treats
 * account binding as possession of a blockchain key.
 */
export function reconcileOwnerReadiness(input: {
  mfa: boolean;
  binding: 'match' | 'mismatch' | 'unconfigured';
  catalog: readonly string[];
  groups?: Readonly<Record<string, readonly string[]>>;
  isConfigured: (key: string) => boolean;
}): Record<string, string> {
  const status = {
    ownerBinding: 'MFA required',
    credentialConfiguration: 'MFA required',
    credentialCoverage: 'MFA required',
    credentialCustody: 'MFA required',
    executionReadiness: 'MFA required'
  };
  if (!input.mfa) return status;
  status.executionReadiness = 'Operation-specific signer and provider authorization required';
  if (input.binding !== 'match') {
    status.ownerBinding = input.binding === 'unconfigured' ? 'Owner binding not configured' : 'Owner binding required';
    status.credentialConfiguration = 'Owner binding required';
    status.credentialCoverage = 'Owner binding required';
    status.credentialCustody = 'Owner binding required';
    return status;
  }
  status.ownerBinding = 'Authenticated account matches configured principal; asset ownership not asserted';
  status.credentialCustody = 'Wallet, hardware, and other dedicated signer credentials remain in their original stores';
  try {
    const keys = [...new Set(input.catalog)].filter(key => !CUSTODY_ONLY.has(key));
    const presentByKey = new Map<string, boolean>();
    let configured = 0;
    for (const key of keys) {
      const present = input.isConfigured(key);
      if (typeof present !== 'boolean') throw Error('Invalid configuration metadata');
      presentByKey.set(key, present);
      if (present) configured++;
    }
    status.credentialCoverage = Object.entries(input.groups || {}).map(([label, references]) => {
      const scoped = [...new Set(references)].filter(key => presentByKey.has(key));
      return scoped.length ? `${label}: ${scoped.filter(key => presentByKey.get(key)).length}/${scoped.length}` : `${label}: unavailable`;
    }).join(' · ') || 'Provider grouping unavailable';
    status.credentialConfiguration = keys.length
      ? `${configured}/${keys.length} operational settings present; authorization unverified`
      : 'Credential catalog unavailable';
  } catch {
    status.credentialConfiguration = 'Credential configuration unavailable';
    status.credentialCoverage = 'Credential configuration unavailable';
  }
  return status;
}
