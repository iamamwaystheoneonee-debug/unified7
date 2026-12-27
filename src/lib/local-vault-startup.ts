// Account-scoped display evidence only. Never use these addresses as signing authority.
const normalEvmAddress = (value: unknown): string | null =>
  typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : null;

export function registeredEvmAddresses(snapshot: unknown): string[] {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const value = snapshot as { success?: unknown; refreshFailed?: unknown; observations?: unknown };
  if (value.success !== true || value.refreshFailed || !Array.isArray(value.observations)) return [];
  const rows = value.observations.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  const records = new Set(rows.filter(row => row.source === 'INTERNAL_LEDGER' &&
    row.evidence === 'INTERNAL_LEDGER_RECORD' && typeof row.walletRecordId === 'string' &&
    row.walletRecordId.length > 0 && !row.walletRecordId.startsWith('watch-'))
    .map(row => row.walletRecordId));
  const addresses = new Set<string>();
  for (const row of rows) {
    if (row.source !== 'ONCHAIN_RPC' || !records.has(row.walletRecordId) ||
        !['AUTHENTICATED_USER_WALLET_RECORD', 'USER_WALLET_AND_IMPORTED_REGISTRY'].includes(String(row.addressEvidence))) continue;
    const address = normalEvmAddress(row.address);
    if (address) addresses.add(address);
  }
  return [...addresses].sort();
}

/** Only public address metadata is retained; never labels, record IDs, secret flags or ciphertext. */
export function localVaultAddresses(records: unknown): string[] {
  if (!Array.isArray(records)) return [];
  const addresses = new Set<string>();
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    const address = normalEvmAddress(record.address);
    if (address) addresses.add(address);
  }
  return [...addresses].sort();
}

export function matchingVaultAddresses(registered: readonly string[], local: readonly string[]): string[] {
  const localSet = new Set(local.map(normalEvmAddress).filter(Boolean));
  return [...new Set(registered.map(normalEvmAddress).filter((address): address is string =>
    address !== null && localSet.has(address)))].sort();
}
