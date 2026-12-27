import { addressReference } from './existing-vault-startup';

const normalizedEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';

/** Called solely by a deliberate watch-tracking click; never opens or unlocks a vault. */
export async function registerExplicitPublicWatch({ address, scopeEmail, isCurrent, request, signal }: {
  address: string;
  scopeEmail: string;
  isCurrent: () => boolean;
  request: typeof fetch;
  signal?: AbortSignal;
}): Promise<'tracked' | 'failed' | 'stale'> {
  const selected = addressReference(address);
  const email = normalizedEmail(scopeEmail);
  if (!isCurrent()) return 'stale';
  if (!selected || !email) return 'failed';
  try {
    const options = { credentials: 'include', cache: 'no-store', redirect: 'error', signal } as const;
    const scope = await request('/api/assets/registered-wallets', { ...options, headers: { Accept: 'application/json' } });
    if (!isCurrent()) return 'stale';
    if (!scope.ok) return 'failed';
    const owner = await scope.json();
    if (!isCurrent()) return 'stale';
    if (owner?.success !== true || owner.source !== 'AUTHENTICATED_USER_WALLET_RECORDS' ||
        normalizedEmail(owner.scopeEmail) !== email || !Array.isArray(owner.addresses)) return 'failed';
    // The server additionally rejects a changed authenticated account before saving.
    const result = await request('/api/assets/wallet-addresses', {
      ...options,
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-U7-Expected-Account': email },
      body: JSON.stringify({ addresses: [{ chain: 'ethereum', address: selected }] })
    });
    if (!isCurrent()) return 'stale';
    if (!result.ok) return 'failed';
    const receipt = await result.json();
    if (!isCurrent()) return 'stale';
    return receipt?.success === true && normalizedEmail(receipt.scopeEmail) === email &&
      receipt.registered === 1 && (receipt.added === 0 || receipt.added === 1) &&
      receipt.ownership === 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' && receipt.balancesChanged === false ? 'tracked' : 'failed';
  } catch {
    return isCurrent() ? 'failed' : 'stale';
  }
}
