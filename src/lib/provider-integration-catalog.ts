export type ProviderConnectionState =
  | 'adapter_present_user_connection_required'
  | 'partner_approval_required'
  | 'credentials_and_adapter_required'
  | 'read_only_adapter_present';

export interface ProviderCapability {
  id: string;
  label: string;
  state: 'available_after_authorized_connection' | 'requires_provider_onboarding' | 'not_implemented';
}

export interface ProviderIntegration {
  id: string;
  name: string;
  category: 'exchange' | 'onramp_offramp' | 'wallet' | 'defi' | 'data';
  connectionState: ProviderConnectionState;
  accountLinked: false;
  capabilities: ProviderCapability[];
  connectionRequirements: string[];
}

export const PROVIDER_INTEGRATION_CATALOG: readonly ProviderIntegration[] = [
  {
    id: 'coinbase',
    name: 'Coinbase',
    category: 'exchange',
    connectionState: 'adapter_present_user_connection_required',
    accountLinked: false,
    capabilities: [
      { id: 'balances.read', label: 'Read account balances', state: 'available_after_authorized_connection' },
      { id: 'orders.write', label: 'Place orders', state: 'not_implemented' },
      { id: 'transfers.write', label: 'Transfer or withdraw assets', state: 'not_implemented' }
    ],
    connectionRequirements: ['Dedicated Coinbase CDP key configured in the server secret store', 'Coinbase must report view=true, trade=false, transfer=false', 'Owner MFA is required to verify the account connection']
  },
  {
    id: 'kraken',
    name: 'Kraken',
    category: 'exchange',
    connectionState: 'adapter_present_user_connection_required',
    accountLinked: false,
    capabilities: [
      { id: 'balances.read', label: 'Read account balances', state: 'available_after_authorized_connection' },
      { id: 'orders.write', label: 'Place orders', state: 'not_implemented' },
      { id: 'transfers.write', label: 'Transfer or withdraw assets', state: 'not_implemented' }
    ],
    connectionRequirements: ['Per-user read-only API key or provider-supported authorization', 'Verified account and permission response']
  },
  {
    id: 'circle-wallets',
    name: 'Circle Programmable Wallets',
    category: 'wallet',
    connectionState: 'adapter_present_user_connection_required',
    accountLinked: false,
    capabilities: [
      { id: 'balances.read', label: 'Read production wallet token balances', state: 'available_after_authorized_connection' },
      { id: 'transfers.write', label: 'Submit wallet transfers', state: 'not_implemented' }
    ],
    connectionRequirements: ['Production Circle API credentials and configured wallet ID', 'Explicit owner binding; sandbox credentials are not used']
  },
  {
    id: 'alchemy',
    name: 'Alchemy RPC',
    category: 'data',
    connectionState: 'read_only_adapter_present',
    accountLinked: false,
    capabilities: [
      { id: 'balances.read', label: 'Read balances for configured public addresses', state: 'available_after_authorized_connection' },
      { id: 'tokens.discover', label: 'Discover ERC-20 balances through indexed RPC', state: 'available_after_authorized_connection' }
    ],
    connectionRequirements: ['Alchemy-compatible indexed JSON-RPC endpoint', 'Address records are watch targets and do not prove ownership or spendability']
  },
  {
    id: 'binance',
    name: 'Binance',
    category: 'exchange',
    connectionState: 'partner_approval_required',
    accountLinked: false,
    capabilities: [
      { id: 'balances.read', label: 'Read account balances', state: 'requires_provider_onboarding' },
      { id: 'orders.write', label: 'Place orders', state: 'not_implemented' },
      { id: 'transfers.write', label: 'Transfer or withdraw assets', state: 'not_implemented' }
    ],
    connectionRequirements: ['Partner eligibility or user-managed read-only API credentials', 'Per-account key permission verification']
  },
  {
    id: 'moonpay',
    name: 'MoonPay',
    category: 'onramp_offramp',
    connectionState: 'credentials_and_adapter_required',
    accountLinked: false,
    capabilities: [
      { id: 'onramp.quote', label: 'Request a purchase quote', state: 'not_implemented' },
      { id: 'offramp.quote', label: 'Request a sell quote', state: 'not_implemented' },
      { id: 'settlement.verify', label: 'Verify provider settlement', state: 'not_implemented' }
    ],
    connectionRequirements: ['Approved production merchant account and credentials', 'Supported jurisdiction and verified webhook/settlement configuration']
  },
  {
    id: 'walletconnect',
    name: 'WalletConnect',
    category: 'wallet',
    connectionState: 'credentials_and_adapter_required',
    accountLinked: false,
    capabilities: [
      { id: 'wallet.session', label: 'Request an explicitly approved wallet session', state: 'not_implemented' },
      { id: 'transaction.simulate', label: 'Simulate a chain transaction', state: 'not_implemented' },
      { id: 'transaction.submit', label: 'Request user-signed chain submission', state: 'not_implemented' }
    ],
    connectionRequirements: ['WalletConnect project ID and domain allowlist', 'Wallet user approval for each session and transaction']
  },
  {
    id: 'aave-v3',
    name: 'Aave V3',
    category: 'defi',
    connectionState: 'read_only_adapter_present',
    accountLinked: false,
    capabilities: [
      { id: 'positions.read', label: 'Read a public Ethereum account position', state: 'available_after_authorized_connection' },
      { id: 'supply.write', label: 'Supply collateral', state: 'not_implemented' },
      { id: 'borrow.write', label: 'Borrow assets', state: 'not_implemented' }
    ],
    connectionRequirements: ['A user-selected Ethereum address; public read results do not prove ownership']
  }
];
