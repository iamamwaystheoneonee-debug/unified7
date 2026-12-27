// This path projects, reads, and matches public metadata only. No signer,
// decryption, transaction, watch registration, or wallet mutation is performed.
export type StartupVaultSelection = { id: string; address: string };
export type ExistingVaultStartupState =
  | { status: 'checking' | 'not-found' | 'ambiguous' | 'unavailable' }
  | { status: 'matched'; vault: StartupVaultSelection };

function addressReference(value: unknown): string | null {
  return typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value)
    ? value.toLowerCase() : null;
}
const normalizedEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';

export function projectRegisteredWalletAddresses(ownerId: string, rows: unknown): string[] {
  if (!ownerId || !Array.isArray(rows) || rows.some(row => !row || row.userId !== ownerId)) {
    throw Error('REGISTERED_WALLET_SCOPE_UNAVAILABLE');
  }
  const addresses = new Set<string>();
  for (const row of rows) {
    if (typeof row.id !== 'string' || !row.id.trim() || typeof row.assetSymbol !== 'string' || !row.assetSymbol.trim() ||
        /^watch-/i.test(row.id.trim()) || /^WATCH_/i.test(row.assetSymbol.trim())) continue;
    const address = addressReference(row.publicAddressEthereum);
    if (address) addresses.add(address);
  }
  return [...addresses];
}

export function selectExistingVault(addresses: unknown, metadata: unknown): ExistingVaultStartupState {
  if (!Array.isArray(addresses) || !Array.isArray(metadata)) return { status: 'unavailable' };
  const allowed = new Set(addresses.map(addressReference).filter(Boolean));
  const seen = new Set<string>();
  const matches: StartupVaultSelection[] = [];
  for (const row of metadata) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || seen.has(row.id)) return { status: 'unavailable' };
    seen.add(row.id);
    const address = addressReference(row.address);
    if (address && allowed.has(address)) matches.push({ id: row.id, address });
  }
  if (matches.length > 1) return { status: 'ambiguous' };
  if (!matches.length) return { status: 'not-found' };
  return { status: 'matched', vault: matches[0] };
}

export function scopeSelectedVaultMetadata<T extends { id: string; address?: string }>(selection: StartupVaultSelection, metadata: T[]): T[] {
  const selected = selectExistingVault([selection.address], metadata);
  if (selected.status !== 'matched' || selected.vault.id !== selection.id) return [];
  return metadata.filter(row => row.id === selection.id && addressReference(row.address) === selected.vault.address);
}

export async function readExistingVaultStartup({ scopeEmail, isCurrent, readRegistered, listMetadata }: {
  scopeEmail: string; isCurrent: () => boolean;
  readRegistered: () => Promise<unknown>; listMetadata: () => Promise<unknown>;
}): Promise<ExistingVaultStartupState | null> {
  if (!isCurrent()) return null;
  try {
    const payload = await readRegistered() as any;
    if (!isCurrent()) return null;
    if (!normalizedEmail(scopeEmail) || payload?.success !== true || payload.source !== 'AUTHENTICATED_USER_WALLET_RECORDS' ||
        normalizedEmail(payload.scopeEmail) !== normalizedEmail(scopeEmail) || !Array.isArray(payload.addresses)) {
      return { status: 'unavailable' };
    }
    if (!payload.addresses.length) return { status: 'not-found' };
    const metadata = await listMetadata();
    if (!isCurrent()) return null;
    return selectExistingVault(payload.addresses, metadata);
  } catch {
    return isCurrent() ? { status: 'unavailable' } : null;
  }
}
