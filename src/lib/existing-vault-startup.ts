// This path projects, reads, and matches public metadata only. No signer,
// decryption, transaction, watch registration, or wallet mutation is performed.
export type StartupVaultSelection = { id: string; address: string };
export type ExistingVaultStartupState =
  | { status: 'checking' | 'not-found' | 'ambiguous' | 'unavailable' }
  | { status: 'matched'; vault: StartupVaultSelection };

export function addressReference(value: unknown): string | null {
  return typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value)
    ? value.toLowerCase() : null;
}
// A URL is only a convenience for text input. It is never a discovery or
// authorization trigger, and ambiguous or malformed parameters are ignored.
export function readVaultAddressQuery(pathname: string, search: string): string {
  if (!/^\/u7\/?$/.test(pathname)) return '';
  const values = new URLSearchParams(search).getAll('vaultAddress');
  return values.length === 1 ? addressReference(values[0]) ?? '' : '';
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

export type ExistingVaultDiscovery = {
  state: ExistingVaultStartupState;
  registeredAddresses: string[];
  localRecordsPresent?: boolean;
};

export async function readExistingVaultStartup({ scopeEmail, isCurrent, readRegistered, listMetadata, explicitAddress }: {
  scopeEmail: string; isCurrent: () => boolean;
  readRegistered: () => Promise<unknown>; listMetadata: () => Promise<unknown>; explicitAddress?: string;
}): Promise<ExistingVaultDiscovery | null> {
  if (!isCurrent()) return null;
  try {
    const payload = await readRegistered() as any;
    if (!isCurrent()) return null;
    if (!normalizedEmail(scopeEmail) || payload?.success !== true || payload.source !== 'AUTHENTICATED_USER_WALLET_RECORDS' ||
        normalizedEmail(payload.scopeEmail) !== normalizedEmail(scopeEmail) || !Array.isArray(payload.addresses)) {
      return { state: { status: 'unavailable' }, registeredAddresses: [] };
    }
    const registeredAddresses = [...new Set<string>((payload.addresses as unknown[]).map(addressReference).filter((value): value is string => value !== null))];
    // Explicit device-local selection does not add a registered account address.
    const explicit = explicitAddress === undefined ? null : addressReference(explicitAddress);
    if (explicitAddress !== undefined && !explicit) return { state: { status: 'not-found' }, registeredAddresses };
    const candidates = explicit ? [explicit] : registeredAddresses;
    if (!candidates.length) return { state: { status: 'not-found' }, registeredAddresses };
    const metadata = await listMetadata();
    if (!isCurrent()) return null;
    return { state: selectExistingVault(candidates, metadata), registeredAddresses,
      localRecordsPresent: Array.isArray(metadata) ? metadata.length > 0 : undefined };
  } catch {
    return isCurrent() ? { state: { status: 'unavailable' }, registeredAddresses: [] } : null;
  }
}

// This is the actual button's handoff: only a fresh exact ID/address survives.
export async function openExactExistingVault(selection: StartupVaultSelection, read: () => Promise<ExistingVaultDiscovery | null>,
  isCurrent: () => boolean, open: (vault: StartupVaultSelection) => void): Promise<ExistingVaultDiscovery | null> {
  if (!isCurrent()) return null;
  const result = await read();
  if (!result || !isCurrent()) return null;
  if (result.state.status === 'matched' && result.state.vault.id === selection.id && result.state.vault.address === selection.address) {
    open(result.state.vault);
  }
  return result;
}

/** Deliberate local selection: discover, then re-read before handing off. */
export async function openExplicitExistingVault(read: () => Promise<ExistingVaultDiscovery | null>,
  isCurrent: () => boolean, open: (vault: StartupVaultSelection) => void): Promise<boolean> {
  if (!isCurrent()) return false;
  const result = await read();
  if (!isCurrent() || result?.state.status !== 'matched') return false;
  let opened = false;
  await openExactExistingVault(result.state.vault, read, isCurrent, vault => {
    open(vault);
    opened = true;
  });
  return opened;
}

export function scopedVaultIsCurrent(selection: StartupVaultSelection | undefined, metadata: { id: string; address?: string } | undefined,
  isCurrent?: () => boolean): boolean {
  return !selection || (isCurrent?.() === true && !!metadata && scopeSelectedVaultMetadata(selection, [metadata]).length === 1);
}
