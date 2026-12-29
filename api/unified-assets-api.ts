import { createPrivateHistoricalEvidenceHandler } from './private-historical-evidence.js';
import { isSessionRevoked } from '../src/lib/session-revocation.js';
import { createContractPreviewHandler, createContractPreviewTargetsHandler } from './account-contract-preview.js';
import { previewAccountContracts } from '../src/lib/account-contract-preview.js';
import { revisionResponse } from './sync-revisions.js';
import { ownerSync } from './owner-sync.js';
import { infrastructureSync } from './infrastructure-sync.js';
import { mountEthReceipts } from './eth-receipts.js';
import { projectRegisteredWalletAddresses } from '../src/lib/existing-vault-startup.js';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { db } from '../src/db/ledger.js';
import { buildEvmWatchTargets, buildEvmWatchTargetsFromUserWallets, mergeEvmWatchTargets, scanConfiguredEvmWatchlist } from '../src/lib/multi-chain-watch-sync.js';
import { getSortedEndpointsForChain } from '../src/lib/rpc-fallback.js';
import { buildUnifiedAssetSnapshot, excludeUnverifiedOnChainPrices, summarizeOnChainValuation } from '../src/lib/unified-asset-registry.js';
import { auditBitcoinAddressUtxos, btcBalanceToSats, isBitcoinAddress } from '../src/lib/bitcoin-utxo-audit.js';
import { scanSolanaWallet, isSolanaPublicKey } from '../src/lib/solana-wallet-scan.js';
import { enrichAssetPrices } from '../src/lib/unified-asset-pricing.js';
import { readEncryptedUnifiedAssetSnapshot } from '../src/lib/unified-asset-snapshot-store.js';
import { fetchWiseLiveBalances } from '../src/lib/wise-live-integration.js';
import { fetchCoinbaseReadOnlyBalances, type CoinbaseProviderBalance } from '../src/lib/coinbase-readonly.js';
import { coinbaseRequest, parseCoinbaseCredentials } from '../src/lib/coinbase-service.js';
import { secretsManager } from '../src/lib/secrets-manager.js';
import { fetchKrakenReadOnlyBalances, krakenPrivateReadRequest, type KrakenProviderBalance } from '../src/lib/kraken-readonly.js';
import { fetchCircleProductionWalletBalances, type CircleProviderBalance } from '../src/lib/circle-wallet-readonly.js';

export const unifiedAssetsRouter = express.Router();
mountEthReceipts(unifiedAssetsRouter);

function requireAuthenticatedUser(req: any, res: any, next: any) {
  const userId = req.user?.id;
  if (!userId || !db.execute('SELECT * FROM users WHERE id = ?', [userId])?.length) {
    return res.status(401).json({ error: 'UNAUTHORIZED_ACCESS', message: 'Authentication required' });
  }
  next();
}

function isCoinbaseOwner(user: any): boolean {
  const ownerUserId = String(process.env.COINBASE_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
  const ownerEmail = String(process.env.COINBASE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
  return Boolean((ownerUserId && String(user?.id || '') === ownerUserId) ||
    (ownerEmail && String(user?.email || '').trim().toLowerCase() === ownerEmail));
}

async function readCoinbaseForUser(user: any): Promise<{ status: string; balances: CoinbaseProviderBalance[]; observedAt: string | null }> {
  if (!isCoinbaseOwner(user)) return { status: 'OWNER_BINDING_REQUIRED', balances: [], observedAt: null };
  const keyId = (await secretsManager.getSecret('COINBASE_READONLY_API_KEY_ID')) ||
    (await secretsManager.getSecret('COINBASE_API_KEY_ID')) ||
    (await secretsManager.getSecret('CDP_API_KEY_NAME')) || '';
  const keySecret = (await secretsManager.getSecret('COINBASE_READONLY_API_SECRET_RAW')) ||
    (await secretsManager.getSecret('COINBASE_API_SECRET_RAW')) ||
    (await secretsManager.getSecret('CDP_API_KEY_PRIVATE_KEY')) || '';
  if (!keyId.trim() || !keySecret.trim()) return { status: 'NOT_CONFIGURED', balances: [], observedAt: null };
  const credentials = parseCoinbaseCredentials(keyId, keySecret);
  if (!credentials.isValid || credentials.keyType !== 'cdp_ec') {
    return { status: 'INVALID_CDP_CREDENTIALS', balances: [], observedAt: null };
  }
  try {
    const observedAt = new Date().toISOString();
    const balances = await fetchCoinbaseReadOnlyBalances({ keyId, secretRaw: keySecret, request: coinbaseRequest, observedAt });
    return { status: 'LIVE_PROVIDER_RESPONSE', balances, observedAt };
  } catch (error) {
    const code = error instanceof Error ? error.message : 'PROVIDER_ERROR';
    return { status: code.startsWith('COINBASE_') ? code : 'PROVIDER_ERROR', balances: [], observedAt: null };
  }
}

function isProviderOwner(user: any, provider: 'KRAKEN' | 'CIRCLE'): boolean {
  const ownerUserId = String(process.env[`${provider}_OWNER_USER_ID`] || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
  const ownerEmail = String(process.env[`${provider}_OWNER_EMAIL`] || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
  return Boolean((ownerUserId && String(user?.id || '') === ownerUserId) ||
    (ownerEmail && String(user?.email || '').trim().toLowerCase() === ownerEmail));
}

async function readKrakenForUser(user: any): Promise<{ status: string; balances: KrakenProviderBalance[] }> {
  if (!isProviderOwner(user, 'KRAKEN')) return { status: 'OWNER_BINDING_REQUIRED', balances: [] };
  const key = (await secretsManager.getSecret('KRAKEN_READONLY_API_KEY')) || (await secretsManager.getSecret('KRAKEN_API_KEY')) || '';
  const secret = (await secretsManager.getSecret('KRAKEN_READONLY_API_SECRET')) || (await secretsManager.getSecret('KRAKEN_API_SECRET')) || '';
  if (!key.trim() || !secret.trim()) return { status: 'NOT_CONFIGURED', balances: [] };
  try {
    return { status: 'LIVE_PROVIDER_RESPONSE', balances: await fetchKrakenReadOnlyBalances({ key, secret, request: krakenPrivateReadRequest }) };
  } catch (error) {
    const code = error instanceof Error ? error.message : 'PROVIDER_ERROR';
    return { status: code.startsWith('KRAKEN_') ? code : 'PROVIDER_ERROR', balances: [] };
  }
}

async function readCircleForUser(user: any): Promise<{ status: string; balances: CircleProviderBalance[] }> {
  if (!isProviderOwner(user, 'CIRCLE')) return { status: 'OWNER_BINDING_REQUIRED', balances: [] };
  const [apiKey, walletId] = await Promise.all([
    secretsManager.getSecret('CIRCLE_PRODUCTION_API_KEY'),
    secretsManager.getSecret('CIRCLE_PRODUCTION_WALLET_ID')
  ]);
  if (!apiKey || !walletId) {
    return { status: process.env.Circle_sandbox_key ? 'SANDBOX_CREDENTIAL_IGNORED' : 'PRODUCTION_WALLET_NOT_CONFIGURED', balances: [] };
  }
  try {
    return { status: 'LIVE_PROVIDER_RESPONSE', balances: await fetchCircleProductionWalletBalances({ apiKey, walletId }) };
  } catch (error) {
    const code = error instanceof Error ? error.message : 'PROVIDER_ERROR';
    return { status: code.startsWith('CIRCLE_') ? code : 'PROVIDER_ERROR', balances: [] };
  }
}

function withProviderObservations(snapshot: any, providerBalances: Array<CoinbaseProviderBalance | KrakenProviderBalance | CircleProviderBalance>, providerStatuses: Record<string, string>): any {
  const providerEvidence = new Set(['COINBASE_LIVE_BALANCE_API', 'KRAKEN_LIVE_BALANCE_API', 'CIRCLE_LIVE_BALANCE_API']);
  const observations = (Array.isArray(snapshot?.observations) ? snapshot.observations : [])
    .filter((item: any) => !providerEvidence.has(item?.evidence));
  const live = buildUnifiedAssetSnapshot([], [], [], [], providerBalances).observations;
  const merged = excludeUnverifiedOnChainPrices([...observations, ...live]);
  const sourceCounts = {
    ...(snapshot?.sourceCounts || {}),
    PROVIDER_API: merged.filter((item) => item.source === 'PROVIDER_API').length
  };
  const networks = (Array.isArray(snapshot?.networks) ? snapshot.networks : [])
    .filter((item: any) => !['Coinbase ', 'Kraken ', 'Circle '].some((prefix) => String(item?.network || '').startsWith(prefix)));
  for (const [provider, status] of Object.entries(providerStatuses)) {
    if (provider === 'alchemy') continue; // Alchemy is a chain RPC source, not an exchange account.
    const balances = providerBalances.filter((item) => item.provider.toLowerCase() === provider);
    if (balances.length || status !== 'OWNER_BINDING_REQUIRED') {
      const profile = provider === 'circle' ? 'mainnet wallet' : 'spot';
      networks.push({ network: `${provider[0].toUpperCase()}${provider.slice(1)} ${profile}`, status, observationCount: balances.length, errors: status === 'LIVE_PROVIDER_RESPONSE' ? 0 : 1 });
    }
  }
  return { ...snapshot, observations: merged, valuation: summarizeOnChainValuation(merged), sourceCounts, networks, providerStatuses: { ...(snapshot?.providerStatuses || {}), ...providerStatuses } };
}

function alchemyDiscoveryStatus(scans: Array<{ status: string; errors: Array<{ code?: string }> }>): string {
  const indexedFailures = scans.reduce((sum, scan) => sum + scan.errors.filter((error) => error.code === 'INDEXED_TOKEN_DISCOVERY_UNAVAILABLE').length, 0);
  const attemptedChains = scans.filter((scan) => scan.status === 'SUCCESS' || scan.status === 'PARTIAL');
  if (!attemptedChains.length) return 'NO_EVM_WATCH_ADDRESSES';
  if (indexedFailures === 0) return 'INDEXED_RPC_DISCOVERY_ACTIVE';
  return indexedFailures < attemptedChains.length ? 'PARTIAL' : 'INDEXED_DISCOVERY_UNAVAILABLE';
}

unifiedAssetsRouter.get('/api/coinbase/balances', requireAuthenticatedUser, async (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await readCoinbaseForUser(req.user);
  if (result.status !== 'LIVE_PROVIDER_RESPONSE') {
    return res.status(result.status === 'OWNER_BINDING_REQUIRED' ? 403 : result.status === 'NOT_CONFIGURED' ? 503 : 502)
      .json({ success: false, status: result.status, balances: [], message: 'Coinbase account balances were not verified; no cached or ledger balance was substituted.' });
  }
  return res.status(200).json({ success: true, status: result.status, source: 'coinbase_advanced_trade_live_api', balances: result.balances, observedAt: result.observedAt });
});

unifiedAssetsRouter.get('/api/kraken/balances', requireAuthenticatedUser, async (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await readKrakenForUser(req.user);
  if (result.status !== 'LIVE_PROVIDER_RESPONSE') return res.status(result.status === 'OWNER_BINDING_REQUIRED' ? 403 : result.status === 'NOT_CONFIGURED' ? 503 : 502)
    .json({ success: false, status: result.status, balances: [], message: 'Kraken account balances were not verified; no cached or ledger balance was substituted.' });
  return res.status(200).json({ success: true, status: result.status, source: 'kraken_spot_live_api', balances: result.balances, observedAt: new Date().toISOString() });
});

unifiedAssetsRouter.get('/api/circle/balances', requireAuthenticatedUser, async (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await readCircleForUser(req.user);
  if (result.status !== 'LIVE_PROVIDER_RESPONSE') return res.status(result.status === 'OWNER_BINDING_REQUIRED' ? 403 : result.status === 'PRODUCTION_WALLET_NOT_CONFIGURED' || result.status === 'SANDBOX_CREDENTIAL_IGNORED' ? 503 : 502)
    .json({ success: false, status: result.status, balances: [], message: 'Circle production wallet balances were not verified; sandbox data and other sources were not substituted.' });
  return res.status(200).json({ success: true, status: result.status, source: 'circle_w3s_live_api', balances: result.balances, observedAt: new Date().toISOString() });
});

// Register public addresses submitted by the authenticated profile. These are watch targets only,
// never proof of ownership, signing authority, or spendability.
unifiedAssetsRouter.post('/api/assets/wallet-addresses', requireAuthenticatedUser, async (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const accounts = db.execute('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const account = Array.isArray(accounts) && accounts.find((row: any) => row?.id === req.user.id);
    const scopeEmail = typeof account?.email === 'string' ? account.email.trim().toLowerCase() : '';
    if (!scopeEmail) return res.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    const expected = req.get('X-U7-Expected-Account');
    if (expected !== undefined && expected.trim().toLowerCase() !== scopeEmail) {
      return res.status(409).json({ success: false, error: 'WALLET_WATCH_SCOPE_CHANGED' });
    }
    const submitted = Array.isArray(req.body?.addresses) ? req.body.addresses : [];
    if (submitted.length < 1 || submitted.length > 50) {
      return res.status(400).json({ success: false, error: 'INVALID_WALLET_ADDRESS_BATCH', message: 'Submit between 1 and 50 public addresses.' });
    }
    const valid: Array<{ chain: 'ethereum' | 'bitcoin' | 'solana'; address: string }> = [];
    for (const entry of submitted) {
      const chain = String(entry?.chain || '').toLowerCase();
      const address = String(entry?.address || '').trim();
      const ok = chain === 'ethereum' ? /^0x[a-fA-F0-9]{40}$/.test(address)
        : chain === 'bitcoin' ? isBitcoinAddress(address, process.env.BTC_NETWORK === 'testnet' ? 'testnet' : 'mainnet')
        : chain === 'solana' ? isSolanaPublicKey(address) : false;
      if (!ok) return res.status(400).json({ success: false, error: 'INVALID_PUBLIC_WALLET_ADDRESS', message: 'One or more addresses failed network-format validation.' });
      // Bech32 accepts either all upper- or all lower-case; validation rejects mixed case.
      // Base58 Bitcoin and Solana public keys are case-sensitive; preserve their spelling.
      const canonical = chain === 'bitcoin' && /^(bc1|tb1)/i.test(address) ? address.toLowerCase() : address;
      valid.push({ chain: chain as 'ethereum' | 'bitcoin' | 'solana', address: canonical });
    }
    const inserted = db.registerWatchAddresses(String(req.user.id), valid);
    console.info('[U7_SYNC] authenticated public watch registration', { requested: valid.length, added: inserted, ownership: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' });
    return res.status(200).json({ success: true, scopeEmail, registered: valid.length, added: inserted, ownership: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS', balancesChanged: false });
  } catch (error) {
    return res.status(503).json({ success: false, error: 'WALLET_ADDRESS_REGISTRATION_FAILED', message: 'Public watch addresses could not be saved. No balances or transactions were changed.' });
  }
});

// Read-only account-scoped candidate preview; no registry or ledger write.
const contractPreviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 50, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => String((req as any).user.id),
  message: { error: 'CONTRACT_PREVIEW_RATE_LIMITED' },
});
const contractPreviewDependencies = {
  readAccount: owner => {
    const accounts = db.execute('SELECT * FROM users WHERE id = ?', [owner]);
    return Array.isArray(accounts) ? accounts.find(row => row?.id === owner) ?? null : null;
  },
  readWallets: owner => db.execute('SELECT * FROM wallets WHERE user_id = ?', [owner]),
  preview: previewAccountContracts,
  isRevoked: isSessionRevoked,
};
// Optional read-only historical register, configured privately on the server and
// scoped to the exact existing authenticated account (not a signer grant).
unifiedAssetsRouter.get('/api/assets/historical-verification', requireAuthenticatedUser, createPrivateHistoricalEvidenceHandler({
  readAccount: contractPreviewDependencies.readAccount,
  isRevoked: isSessionRevoked,
  readRegister: () => process.env.U7_PRIVATE_HISTORICAL_EVIDENCE_JSON,
}));
unifiedAssetsRouter.get('/api/assets/contract-preview/targets', requireAuthenticatedUser, createContractPreviewTargetsHandler(contractPreviewDependencies));
unifiedAssetsRouter.post('/api/assets/contract-preview', requireAuthenticatedUser, contractPreviewLimiter, createContractPreviewHandler(contractPreviewDependencies));

// Same canonical /api/assets session guard; current public account references
// only. A matching browser vault is still locked and is not proof of ownership.
unifiedAssetsRouter.get('/api/assets/registered-wallets', requireAuthenticatedUser, (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const owner = req.user.id;
    const accounts = db.execute('SELECT * FROM users WHERE id = ?', [owner]);
    const account = Array.isArray(accounts) && accounts.find((row: any) => row?.id === owner);
    if (!account || typeof account.email !== 'string' || !account.email.trim()) {
      return res.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }
    const wallets = db.execute('SELECT * FROM wallets WHERE user_id = ?', [owner]);
    const addresses = projectRegisteredWalletAddresses(owner, wallets);
    return res.json({ success: true, source: 'AUTHENTICATED_USER_WALLET_RECORDS',
      scopeEmail: account.email.trim().toLowerCase(), addresses });
  } catch {
    return res.status(503).json({ error: 'REGISTERED_WALLET_SCOPE_UNAVAILABLE' });
  }
});

unifiedAssetsRouter.get('/api/assets/connections', requireAuthenticatedUser, async (req: any, res: any) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const [account, infra] = await Promise.all([ownerSync(req.user), infrastructureSync(req.user)]);
    const rows = Object.entries({ ...account, ...infra }).map(([id, status]) => ({ id, status }));
    // These are already redacted metadata statuses; do not log credentials,
    // owner identifiers, addresses, balance amounts or provider payloads.
    console.info('[U7_SYNC] authenticated connections', {
      session: account.session, sessionMfa: account.sessionMfa,
      walletReferences: account.walletReferences, ledgerBackend: account.ledgerBackend,
      ledgerHistory: account.ledgerHistory, providerReferences: account.providerReferences,
      trustMesh: account.trustMesh, github: infra.github, render: infra.render,
      cloudflare: infra.cloudflare, domain: infra.domain
    });
    return res.json(revisionResponse(String(req.user.id), 'connections', req.query.since, rows));
  } catch {
    console.warn('[U7_SYNC] CONNECTION_SYNC_UNAVAILABLE');
    return res.status(503).json({ error: 'CONNECTION_SYNC_UNAVAILABLE' });
  }
});

function sendInventory(req: any, res: any, payload: any) {
  const loggedObservations = Array.isArray(payload.observations) ? payload.observations : [];
  const sourceCounts = Object.fromEntries(['ONCHAIN_RPC', 'INTERNAL_LEDGER', 'IMPORTED_REGISTRY', 'PROVIDER_API'].map(source =>
    [source, loggedObservations.filter((item: any) => item?.source === source).length]));
  const safeStatus = (value: unknown) => typeof value === 'string' && /^[A-Z0-9_]{1,80}$/.test(value) ? value : 'UNVERIFIED';
  console.info('[U7_SYNC] authenticated asset inventory', {
    observationCount: loggedObservations.length, sourceCounts, cached: Boolean(payload.cache),
    valuation: safeStatus(payload.valuation?.status), pricing: safeStatus(payload.pricing?.status),
    coinbase: safeStatus(payload.providerStatuses?.coinbase), kraken: safeStatus(payload.providerStatuses?.kraken),
    circle: safeStatus(payload.providerStatuses?.circle)
  });
  if (req.query.sync !== '1') return res.status(200).json(payload);
  const { observations, ...metadata } = payload;
  try {
    return res.json({ ...metadata, page: revisionResponse(String(req.user.id), 'inventory', req.query.since, observations) });
  } catch {
    return res.status(409).json({ error: 'INVENTORY_REVISION_CONFLICT' });
  }
}

// Dedicated read-only endpoint. It deliberately does not mount the broader custom API router.
unifiedAssetsRouter.get('/api/assets/unified', requireAuthenticatedUser, async (req: any, res: any) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const cached = await readEncryptedUnifiedAssetSnapshot(String(req.user.id));
    if (cached) {
      const [coinbase, kraken, circle] = await Promise.all([
        readCoinbaseForUser(req.user), readKrakenForUser(req.user), readCircleForUser(req.user)
      ]);
      const providerBalances = [...coinbase.balances, ...kraken.balances, ...circle.balances];
      const snapshot = withProviderObservations(cached.snapshot, providerBalances, {
        coinbase: coinbase.status, kraken: kraken.status, circle: circle.status,
        alchemy: 'CACHED_RPC_SCAN_PROVIDER_DETAIL_UNAVAILABLE'
      });
      return sendInventory(req, res, {
        success: true,
        scope: 'READ_ONLY_MULTI_SOURCE_ASSET_INVENTORY',
        limitations: [
          'Cached observations are source-separated. Ownership, signing authority, and spendability are not asserted.',
          'Imported registry and public watch addresses remain unverified and are excluded from authenticated-wallet on-chain valuation.',
          'Provider-held fiat is included only when an explicit owner binding and a live provider response exist.'
        ],
        ...snapshot,
        cache: { source: 'ENCRYPTED_PERSISTENT_SYNC_WORKER', ageMs: cached.ageMs, generatedAt: cached.generatedAt }
      });
    }

    const ledgerWallets = db.execute('SELECT * FROM wallets WHERE user_id = ?', [req.user.id]) as Array<Record<string, any>>;
    if (!Array.isArray(ledgerWallets)) {
      return res.status(503).json({ success: false, error: 'USER_WALLET_INVENTORY_UNAVAILABLE', message: 'Wallet records are unavailable; no inventory was asserted.' });
    }
    const userWalletTargets = buildEvmWatchTargetsFromUserWallets(ledgerWallets.map((wallet: any) => ({
      id: String(wallet.id || ''),
      publicAddressEthereum: String(wallet.publicAddressEthereum || wallet.public_address_ethereum || ''),
      assetSymbol: String(wallet.assetSymbol || wallet.asset_symbol || '')
    })));
    const importedOwnerUserId = String(process.env.UNIFIED_ASSET_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
    const importedOwnerEmail = String(process.env.UNIFIED_ASSET_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
    const allowImportedRegistry = Boolean(
      (importedOwnerUserId && String(req.user.id) === importedOwnerUserId) ||
      (importedOwnerEmail && String(req.user.email || '').trim().toLowerCase() === importedOwnerEmail)
    );
    const evmTargets = allowImportedRegistry ? mergeEvmWatchTargets(buildEvmWatchTargets(), userWalletTargets) : userWalletTargets;
    const evmScans = await scanConfiguredEvmWatchlist(evmTargets);

    const bitcoinAudits = await Promise.all(ledgerWallets.map(async (wallet: any) => {
      const address = String(wallet.publicAddressBitcoin || wallet.public_address_bitcoin || '').trim();
      if (!address) return null;
      const expectedLedgerSats = String(wallet.assetSymbol || wallet.asset_symbol || '').toUpperCase() === 'BTC' ? btcBalanceToSats(wallet.balance) : null;
      return { walletRecordId: String(wallet.id || ''), audit: await auditBitcoinAddressUtxos({
        address, expectedLedgerSats, network: process.env.BTC_NETWORK === 'testnet' ? 'testnet' : 'mainnet'
      }) };
    }));
    const solanaScans = await Promise.all(ledgerWallets.map(async (wallet: any) => {
      const address = String(wallet.publicAddressSolana || wallet.public_address_solana || '').trim();
      if (!address) return null;
      return scanSolanaWallet({ id: String(wallet.id || ''), address }, {
        rpcUrl: process.env.SOLANA_RPC_URL || getSortedEndpointsForChain('Solana')[0],
        network: process.env.SOLANA_NETWORK === 'devnet' ? 'devnet' : 'mainnet-beta'
      });
    }));

    const ownerUserId = String(process.env.WISE_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
    const ownerEmail = String(process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
    const isWiseOwner = Boolean((ownerUserId && String(req.user.id) === ownerUserId) ||
      (ownerEmail && String(req.user.email || '').trim().toLowerCase() === ownerEmail));
    let wiseProviderBalances: Array<{ provider: string; profileType: string; currency: string; amount: number | string; observedAt: string }> = [];
    if (isWiseOwner) {
      try {
        const balances = await fetchWiseLiveBalances();
        wiseProviderBalances = balances.map((balance) => ({
          provider: 'Wise', profileType: String(balance.type || 'profile'),
          currency: String(balance.currency || ''), amount: Number(balance.amount),
          providerAccountRef: String(balance.profileId || '') + ':' + String(balance.balanceId || ''),
          observedAt: new Date().toISOString()
        }));
      } catch { /* Provider balances stay absent when live verification fails. */ }
    }
    const [coinbase, kraken, circle] = await Promise.all([
      readCoinbaseForUser(req.user), readKrakenForUser(req.user), readCircleForUser(req.user)
    ]);
    const providerBalances = [...wiseProviderBalances, ...coinbase.balances, ...kraken.balances, ...circle.balances];

    const snapshot = buildUnifiedAssetSnapshot(
      ledgerWallets, evmScans,
      bitcoinAudits.filter((item): item is NonNullable<typeof item> => item !== null),
      solanaScans.filter((item): item is NonNullable<typeof item> => item !== null),
      providerBalances
    );
    const pricing = await enrichAssetPrices(snapshot.observations);
    return sendInventory(req, res, {
      success: true,
      scope: 'READ_ONLY_MULTI_SOURCE_ASSET_INVENTORY',
      limitations: [
        'Provider-held balances require explicit owner binding and live provider responses.',
        'Imported registry and public watch addresses remain unverified and are excluded from authenticated-wallet on-chain valuation.',
        'Automatic ERC-20 discovery requires an Alchemy-compatible indexed RPC; otherwise configured watch contracts only.',
        'Bitcoin and Solana scans use public addresses stored on authenticated wallet records and configured networks.',
        'Prices may be partial/rate-limited; missing prices remain null.',
        'Internal ledger/provider fiat are excluded from on-chain valuation to avoid double counting.',
        'Address records are not proof of ownership, signing authority, or spendability. No transactions are executed.'
      ],
      ...snapshot,
      providerStatuses: { coinbase: coinbase.status, kraken: kraken.status, circle: circle.status, alchemy: alchemyDiscoveryStatus(evmScans) },
      observations: pricing.observations,
      valuation: summarizeOnChainValuation(pricing.observations),
      pricing: { status: pricing.status, provider: pricing.provider, observedAt: pricing.observedAt }
    });
  } catch {
    console.warn('[U7_SYNC] UNIFIED_ASSET_SNAPSHOT_FAILED');
    return res.status(503).json({
      success: false, error: 'UNIFIED_ASSET_SNAPSHOT_FAILED',
      message: 'Read-only asset observations are unavailable. No ledger or wallet state was changed.'
    });
  }
});

export default unifiedAssetsRouter;
