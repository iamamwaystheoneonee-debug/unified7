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
  { id: 'alerts-and-admin', displayName: 'Alert recipient / admin policy', category: 'security', envKeys: ['ALERT_RECIPIENT_EMAIL', 'SOVEREIGN_ADMIN_EMAILS'], notes: 'Email addresses are configuration metadata, not credentials.' },
  { id: 'security-runtime', displayName: 'Runtime security settings', category: 'security', envKeys: ['JWT_SECRET', 'SOVEREIGN_ENCRYPTION_KEY', 'SOVEREIGN_DEV_SECRET_SEED'], notes: 'High-impact keys. Presence checks only; never rotate automatically or display.' },
  { id: 'email-smtp', displayName: 'SMTP sender configuration', category: 'messaging', envKeys: ['SMTP_FROM'], notes: 'Sender address must be verified by the email provider.' },
  { id: 'bitcoin-network-flags', displayName: 'Bitcoin network/broadcast settings', category: 'wallet', envKeys: ['BTC_NETWORK', 'BTC_ENABLE_BROADCAST'], notes: 'Broadcast setting is operationally sensitive; no action is triggered by this catalog.' },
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
    configured: missingRequiredKeys.length === 0,
  };
}

export function inspectCredentialCatalog(
  env: Record<string, string | undefined> = process.env,
) {
  return CREDENTIAL_INTEGRATION_MAP.map(integration => inspectCredentialIntegration(integration, env));
}
