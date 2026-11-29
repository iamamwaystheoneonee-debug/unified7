/**
 * UNIFIED7 credential-to-integration map.
 *
 * This file intentionally stores names and metadata only—never credential values.
 * Presence checks return booleans and do not validate or contact providers.
 */
export type CredentialIntegrationCategory =
  | 'payments'
  | 'banking'
  | 'exchange'
  | 'custody'
  | 'wallet'
  | 'cloud'
  | 'developer'
  | 'messaging'
  | 'identity'
  | 'accounting'
  | 'security';

export interface CredentialIntegrationDefinition {
  id: string;
  displayName: string;
  category: CredentialIntegrationCategory;
  envKeys: readonly string[];
  requiredKeys?: readonly string[];
  notes: string;
}

export const CREDENTIAL_INTEGRATION_MAP: readonly CredentialIntegrationDefinition[] = [
  { id: 'apple-wallet-passkit', displayName: 'Apple Pay / Wallet PassKit', category: 'wallet', envKeys: ['APPLE_PAY___APPLE_WALLET__PASSKIT__API_KEY'], notes: 'PassKit API integration; requires provider-side entitlement.' },
  { id: 'binance-us', displayName: 'Binance US', category: 'exchange', envKeys: ['BINANCE___BINANCE_US_API_KEY'], notes: 'API key only; check permissions and IP allowlist at provider.' },
  { id: 'bitfinex-lightning', displayName: 'Bitfinex / Lightning', category: 'exchange', envKeys: ['BITFINEX___LIGHTNING_NETWORK_API_KEY'], notes: 'Credential mapping only; confirm actual provider product.' },
  { id: 'bitcoin-rpc', displayName: 'Bitcoin Core RPC', category: 'wallet', envKeys: ['BTC_RPC_URL', 'BTC_RPC_USER', 'BTC_RPC_PASSWORD'], requiredKeys: ['BTC_RPC_URL'], notes: 'RPC endpoint and authentication. Never expose to browser.' },
  { id: 'bitcoin-core-runtime-rpc', displayName: 'Bitcoin Core runtime RPC adapter', category: 'wallet', envKeys: ['BITCOIN_RPC_URL', 'BITCOIN_RPC_USER', 'BITCOIN_RPC_PASSWORD'], requiredKeys: ['BITCOIN_RPC_URL', 'BITCOIN_RPC_USER', 'BITCOIN_RPC_PASSWORD'], notes: 'Runtime adapter aliases; credentials must be configured explicitly. No fallback password is accepted.' },
  { id: 'bitcoin-signing', displayName: 'Bitcoin signing', category: 'wallet', envKeys: ['BTC_SIGNING_WIF', 'BTC_SOURCE_ADDRESS'], requiredKeys: ['BTC_SOURCE_ADDRESS'], notes: 'Signing key is high-risk; do not use in automated checks or display.' },
  { id: 'circle-usdc', displayName: 'Circle Programmable Wallets', category: 'custody', envKeys: ['CIRCLE_USDC___PROGRAMMABLE_WALLETS_API_KEY'], notes: 'Credential presence is not proof of wallet authorization.' },
  { id: 'coinbase-prime', displayName: 'Coinbase Prime / Advanced', category: 'exchange', envKeys: ['COINBASE_ADVANCED___PRIME_API_KEY', 'COINBASE_API_KEY_ID', 'COINBASE_API_SECRET_RAW'], requiredKeys: ['COINBASE_API_KEY_ID', 'COINBASE_API_SECRET_RAW'], notes: 'Private signing key must remain server-side and be parsed securely.' },
  { id: 'coinbase-developer', displayName: 'Coinbase Developer Platform', category: 'wallet', envKeys: ['COINBASE_DEVELOPER_PLATFORM_API_KEY'], notes: 'Separate credential from exchange API keys.' },
  { id: 'crypto-com-pay', displayName: 'Crypto.com Pay', category: 'payments', envKeys: ['CRYPTO_COM_EXCHANGE___PAY_API_KEY'], notes: 'Provider-specific payment API.' },
  { id: 'discord-slack', displayName: 'Discord / Slack notifications', category: 'messaging', envKeys: ['DISCORD___SLACK_WEBHOOKS_API_KEY'], notes: 'Webhook credentials; avoid posting sensitive transaction details.' },
  { id: 'firebase-firestore', displayName: 'Firebase / Firestore', category: 'cloud', envKeys: ['FIREBASE___FIRESTORE_DB_API_KEY'], notes: 'Use server-side authorization rules; API key alone is not service identity.' },
  { id: 'fireblocks', displayName: 'Fireblocks MPC custody', category: 'custody', envKeys: ['FIREBLOCKS_MPC_CUSTODY_API_KEY'], notes: 'Credential presence does not verify workspace, vault, or signing policy.' },
  { id: 'gemini-exchange', displayName: 'Gemini ActiveTrader', category: 'exchange', envKeys: ['GEMINI_ACTIVETRADER_API_KEY'], notes: 'Exchange credential; verify scopes and withdrawal restrictions.' },
  { id: 'gemini-ai', displayName: 'Google Gemini AI', category: 'cloud', envKeys: ['GEMINI_API_KEY'], notes: 'AI API credential, separate from exchange credentials.' },
  { id: 'github', displayName: 'GitHub', category: 'developer', envKeys: ['GITHUB_TOKEN'], notes: 'Use least-privilege token scopes and expiry.' },
  { id: 'gitlab', displayName: 'GitLab DevOps', category: 'developer', envKeys: ['GITLAB_DEVOPS_PLATFORM_API_KEY'], notes: 'Limit to required projects and scopes.' },
  { id: 'google-drive', displayName: 'Google Cloud / Drive', category: 'cloud', envKeys: ['GOOGLE_CLOUD___DRIVE_API_KEY'], notes: 'OAuth consent and API restrictions are separate from key presence.' },
  { id: 'google-pay', displayName: 'Google Pay Web / Android', category: 'payments', envKeys: ['GOOGLE_PAY_WEB___ANDROID_API_KEY'], notes: 'Payment integration configuration.' },
  { id: 'google-wallet-passes', displayName: 'Google Wallet Passes', category: 'wallet', envKeys: ['GOOGLE_WALLET___PASSES_API_API_KEY'], notes: 'Pass issuer credentials/permissions must be separately verified.' },
  { id: 'kraken', displayName: 'Kraken', category: 'exchange', envKeys: ['KRAKEN_API_KEY', 'KRAKEN_API_SECRET'], requiredKeys: ['KRAKEN_API_KEY', 'KRAKEN_API_SECRET'], notes: 'Exchange API; check scopes and withdrawal permissions.' },
  { id: 'kraken-pro', displayName: 'Kraken Pro Spot', category: 'exchange', envKeys: ['KRAKEN_PRO___SPOT_EXCHANGE_API_KEY'], notes: 'Separate mapping; verify whether this key is distinct/active.' },
  { id: 'ledger-hardware-vault', displayName: 'Ledger / Hardware Vault', category: 'custody', envKeys: ['LEDGER_LIVE___HARDWARE_VAULT_API_KEY'], notes: 'Hardware signing should not be represented by API key presence alone.' },
  { id: 'lithic', displayName: 'Lithic Card Issuing', category: 'payments', envKeys: ['LITHIC_CARD_ISSUING___PRIVACY_API_API_KEY'], notes: 'Card issuer credentials.' },
  { id: 'mailersend', displayName: 'MailerSend', category: 'messaging', envKeys: ['MAILERSEND_API_KEY'], notes: 'Outbound alert delivery.' },
  { id: 'marqeta', displayName: 'Marqeta Card Issuing', category: 'payments', envKeys: ['MARQETA_MODERN_CARD_ISSUING_API_KEY'], notes: 'Card program integration.' },
  { id: 'marshall-wallet', displayName: 'Marshall EVM Wallet', category: 'wallet', envKeys: ['MARSHALL_WALLET_PRIVATE_KEY', 'VITE_MARSHALL_ADDRESS'], requiredKeys: ['VITE_MARSHALL_ADDRESS'], notes: 'Private key is server-only; public address may be client-visible. Presence is not ownership proof.' },
  { id: 'mempool-bitcoin', displayName: 'Mempool.space Bitcoin API', category: 'wallet', envKeys: ['MEMPOOL_SPACE_BITCOIN_RPC_API_KEY'], notes: 'Read-only chain data API.' },
  { id: 'moonpay', displayName: 'MoonPay', category: 'payments', envKeys: ['MOONPAY_API_KEY'], notes: 'On-ramp provider; verify account, limits and webhook signature.' },
  { id: 'okx-web3', displayName: 'OKX Unified / Web3', category: 'exchange', envKeys: ['OKX_UNIFIED_ACCOUNT___WEB3_API_KEY'], notes: 'Provider product and scopes require verification.' },
  { id: 'openai', displayName: 'OpenAI API', category: 'cloud', envKeys: ['OPENAI_API___GPT_4O_API_KEY'], notes: 'AI API credential; server-side only.' },
  { id: 'plaid', displayName: 'Plaid', category: 'banking', envKeys: ['PLAID_SECRET'], notes: 'Use the matching environment and approved institution connections.' },
  { id: 'quickbooks-xero', displayName: 'QuickBooks / Xero', category: 'accounting', envKeys: ['QUICKBOOKS___XERO_SYNC_API_KEY'], notes: 'OAuth/API mapping; verify which accounting provider this credential belongs to.' },
  { id: 'render-deploy', displayName: 'Render deployment control', category: 'developer', envKeys: ['RENDER_DEPLOY_HOOK_KEY', 'RENDER_SERVICE_ID'], requiredKeys: ['RENDER_SERVICE_ID'], notes: 'Deployment hook is sensitive; never surface its value or invoke it from health checks.' },
  { id: 'replit', displayName: 'Replit Deployments', category: 'developer', envKeys: ['REPLIT_WORKSPACE___DEPLOYMENTS_API_KEY'], notes: 'Workspace/deployment API.' },
  { id: 'retool', displayName: 'Retool internal tools', category: 'developer', envKeys: ['RETOOL_INTERNAL_TOOLS_API_KEY'], notes: 'Internal-tool access; scope and access policy should be reviewed.' },
  { id: 'samsung-pay', displayName: 'Samsung Pay / Knox', category: 'payments', envKeys: ['SAMSUNG_PAY___KNOX_ENGINE_API_KEY'], notes: 'Wallet/payment integration.' },
  { id: 'samsung-wallet', displayName: 'Samsung Wallet Digital Keys / Cards', category: 'wallet', envKeys: ['SAMSUNG_WALLET_DIGITAL_KEYS___CARDS_API_KEY'], notes: 'Digital key/card provider integration.' },
  { id: 'stripe', displayName: 'Stripe', category: 'payments', envKeys: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_WEBHOOK_SECRET2', 'STRIPE_AUTO_TOPUP_ENABLED'], requiredKeys: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'], notes: 'Presence-only. Auto-top-up flag must be gated by explicit policy and limits.' },
  { id: 'stripe-issuing', displayName: 'Stripe Issuing', category: 'payments', envKeys: ['STRIPE_ISSUING___VIRTUAL_CARDS_API_KEY'], notes: 'Issuing capability/account eligibility must be verified.' },
  { id: 'supabase', displayName: 'Supabase backend', category: 'cloud', envKeys: ['SUPABASE_BACKEND___POSTGRES_API_KEY'], notes: 'Backend key; never expose elevated credentials to client.' },
  { id: 'vercel', displayName: 'Vercel Edge / Serverless', category: 'developer', envKeys: ['VERCEL_EDGE___SERVERLESS_API_KEY'], notes: 'Deployment and serverless platform access.' },
  { id: 'webflow', displayName: 'Webflow CMS', category: 'cloud', envKeys: ['WEBFLOW_VISUAL_CMS_API_KEY'], notes: 'CMS API access.' },
  { id: 'wise', displayName: 'Wise multi-currency', category: 'banking', envKeys: ['WISE_API_TOKEN', 'WISE_PROFILE_ID'], requiredKeys: ['WISE_API_TOKEN', 'WISE_PROFILE_ID'], notes: 'Profile ID is metadata; token authorization and profile ownership require verification.' },
  { id: 'alerts-and-admin', displayName: 'Alert recipient / admin policy', category: 'security', envKeys: ['ALERT_RECIPIENT_EMAIL', 'SOVEREIGN_ADMIN_EMAILS'], requiredKeys: [], notes: 'Email addresses are configuration metadata, not credentials.' },
  { id: 'security-runtime', displayName: 'Runtime security settings', category: 'security', envKeys: ['JWT_SECRET', 'SOVEREIGN_ENCRYPTION_KEY', 'SOVEREIGN_DEV_SECRET_SEED'], requiredKeys: [], notes: 'High-impact keys. Presence checks only; never rotate automatically or display.' },
  { id: 'email-smtp', displayName: 'SMTP sender configuration', category: 'messaging', envKeys: ['SMTP_FROM'], notes: 'Sender address must be verified by the email provider.' },
  { id: 'bitcoin-network-flags', displayName: 'Bitcoin network/broadcast settings', category: 'wallet', envKeys: ['BTC_NETWORK', 'BTC_ENABLE_BROADCAST'], notes: 'Broadcast setting is operationally sensitive; no action is triggered by this catalog.' },
  { id: 'transak', displayName: 'Transak on-ramp', category: 'payments', envKeys: ['TRANSAK_API_KEY', 'VITE_TRANSAK_API_KEY'], requiredKeys: ['TRANSAK_API_KEY'], notes: 'Server key is sensitive; browser key is public only when provider explicitly documents it.' },
  { id: 'google-pay-merchant', displayName: 'Google Pay merchant configuration', category: 'payments', envKeys: ['GOOGLE_PAY_MERCHANT_ID', 'GOOGLE_PAY_MERCHANT_NAME', 'GOOGLE_PAY_ENV'], requiredKeys: ['GOOGLE_PAY_MERCHANT_ID'], notes: 'Merchant registration and production approval must be verified separately.' },
  { id: 'google-wallet-issuer', displayName: 'Google Wallet issuer', category: 'wallet', envKeys: ['GOOGLE_WALLET_ISSUER_ID'], notes: 'Issuer ID is metadata; API authorization must be verified separately.' },
  { id: 'plaid-connection', displayName: 'Plaid Link and API', category: 'banking', envKeys: ['PLAID_CLIENT_ID', 'PLAID_SECRET', 'PLAID_ENV'], requiredKeys: ['PLAID_CLIENT_ID', 'PLAID_SECRET'], notes: 'Environment must match the connected Plaid workspace; no institution link is inferred.' },
  { id: 'coinbase-cdp', displayName: 'Coinbase Developer Platform signing', category: 'wallet', envKeys: ['CDP_API_KEY_NAME', 'CDP_API_KEY_PRIVATE_KEY'], requiredKeys: ['CDP_API_KEY_NAME', 'CDP_API_KEY_PRIVATE_KEY'], notes: 'Private key is high-risk and server-only; presence does not authorize signing.' },
  { id: 'twilio', displayName: 'Twilio SMS', category: 'messaging', envKeys: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'], requiredKeys: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'], notes: 'Account and sender verification are provider-side checks.' },
  { id: 'smtp', displayName: 'SMTP transport', category: 'messaging', envKeys: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_SECURE', 'SMTP_FROM'], requiredKeys: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'], notes: 'Transport connectivity and sender authorization are not checked by presence.' },
  { id: 'bitcoin-rpc-signing-options', displayName: 'Bitcoin RPC and fee policy', category: 'wallet', envKeys: ['BTC_FEE_RATE_SAT_VB', 'BTC_RPC_USER', 'BTC_RPC_PASSWORD', 'BTC_SIGNING_WIF', 'BTC_SOURCE_ADDRESS'], requiredKeys: ['BTC_SOURCE_ADDRESS'], notes: 'RPC passwords and signing keys are server-only; broadcast remains disabled unless separately approved.' },
  { id: 'atm-provider', displayName: 'ATM provider adapter', category: 'payments', envKeys: ['ATM_PROVIDER_API_URL', 'ATM_PROVIDER_API_KEY', 'ATM_PROVIDER_MERCHANT_ID', 'ATM_PROVIDER_WEBHOOK_SECRET', 'ATM_ENABLE_LIVE_OPERATIONS'], requiredKeys: ['ATM_PROVIDER_API_URL', 'ATM_PROVIDER_API_KEY', 'ATM_PROVIDER_MERCHANT_ID'], notes: 'Live operations require explicit enablement and provider-side verification.' },
  { id: 'chain-rpc', displayName: 'Multi-chain read-only RPC', category: 'wallet', envKeys: ['EVM_RPC_URL_1', 'EVM_RPC_URL_10', 'EVM_RPC_URL_56', 'EVM_RPC_URL_137', 'EVM_RPC_URL_42161', 'EVM_RPC_URL_8453', 'SOLANA_RPC_URL'], requiredKeys: [], notes: 'RPC URLs may contain embedded credentials; never return their values to the UI.' },
  { id: 'price-oracle', displayName: 'CoinGecko price oracle', category: 'cloud', envKeys: ['COINGECKO_API_KEY'], notes: 'Optional API key; public rate-limited access may be available.' },
  { id: 'alert-webhooks', displayName: 'Operations alert webhooks', category: 'messaging', envKeys: ['NODE_ALERT_WEBHOOK_URL', 'DISCORD_WEBHOOK_URL', 'TELEGRAM_WEBHOOK_URL'], requiredKeys: [], notes: 'Webhook URLs are bearer credentials and must remain server-side.' },
  { id: 'wire-receipt-seal', displayName: 'Wire receipt integrity seal', category: 'security', envKeys: ['WIRE_RECEIPT_HMAC_SECRET'], requiredKeys: ['WIRE_RECEIPT_HMAC_SECRET'], notes: 'HMAC key is high-impact; presence is not proof of valid receipt signatures.' },
  { id: 'wise-mtls', displayName: 'Wise mutual TLS material', category: 'banking', envKeys: ['WISE_MTLS_CERT_PATH', 'WISE_MTLS_KEY_PATH'], requiredKeys: ['WISE_MTLS_CERT_PATH', 'WISE_MTLS_KEY_PATH'], notes: 'Filesystem paths only; file existence and certificate validity require separate checks.' },
  { id: 'wise-profile-metadata', displayName: 'Wise profile metadata', category: 'banking', envKeys: ['WISE_PROFILE_NAME'], notes: 'Display metadata only; does not establish profile ownership.' },
] as const;

/** Only reports environment-variable presence. It never returns or logs values. */
export function inspectCredentialIntegration(
  integration: CredentialIntegrationDefinition,
  env: Record<string, string | undefined> = process.env,
): { id: string; presentKeys: string[]; missingRequiredKeys: string[]; configured: boolean } {
  const presentKeys = integration.envKeys.filter((key => Boolean(env[key]?.trim())));
  const required = integration.requiredKeys ?? integration.envKeys;
  const missingRequiredKeys = required.filter(key => !env[key]?.trim());
  return {
    id: integration.id,
    presentKeys,
    missingRequiredKeys,
    // Empty requiredKeys means this is an optional provider family: at least one
    // configured endpoint/setting is enough for presence status, not connectivity.
    configured: missingRequiredKeys.length === 0 && presentKeys.length > 0,
  };
}

export function inspectCredentialCatalog(
  env: Record<string, string | undefined> = process.env,
) {
  return CREDENTIAL_INTEGRATION_MAP.map(integration => inspectCredentialIntegration(integration, env));
}
