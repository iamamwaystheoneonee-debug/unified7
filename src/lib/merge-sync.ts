export type SyncPage = { revision: string; rows: Array<{ id: string; [key: string]: any }> };
export function mergeSync(previous: SyncPage | undefined, incoming: SyncPage & {base: string | null}): SyncPage {
  if (!incoming || !/^[a-f0-9]{64}$/.test(incoming.revision) || !Array.isArray(incoming.rows) ||
      (incoming.base !== null && (!previous || previous.revision !== incoming.base))) throw Error('SYNC_CONFLICT');
  const rows = new Map((incoming.base === null ? [] : previous!.rows).map(r => [r.id, r]));
  const seen = new Set<string>();
  for (const row of incoming.rows) {
    if (typeof row?.id !== 'string' || !row.id || seen.has(row.id)) throw Error('SYNC_CONFLICT');
    rows.set(row.id, row);
    seen.add(row.id);
  }
  return { revision: incoming.revision, rows: [...rows.values()] };
}
