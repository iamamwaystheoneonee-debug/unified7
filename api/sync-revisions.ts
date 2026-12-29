import { createHash } from 'node:crypto';

type RecordRow = { id: string; [key: string]: unknown };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Bounded, process-local index. No balances, credentials or raw record identifiers are retained.
const indexes = new Map<string, Map<string, string>>();
export function revisionResponse(owner: string, stream: string, base: string | undefined, rows: RecordRow[]) {
  const index = new Map<string, string>();
  const unique = new Map<string, RecordRow>();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id) throw Error('INVALID_SYNC_ROW');
    const key = hash(row.id);
    const digest = hash(row);
    if (index.has(key) && index.get(key) !== digest) throw Error('SYNC_CONFLICT');
    index.set(key, digest);
    unique.set(key, row);
  }
  const revision = hash([owner, stream, [...index]]);
  const scope = hash([owner, stream]);
  const previous = typeof base === 'string' && /^[a-f0-9]{64}$/.test(base)
    ? indexes.get(scope + base) : undefined;
  if (index.size <= 12000) {
    indexes.delete(scope + revision);
    indexes.set(scope + revision, index);
    while (indexes.size > 32) indexes.delete(indexes.keys().next().value!);
  }
  const changes = [...unique].filter(([key]) => previous?.get(key) !== index.get(key)).map(([,row]) => row);
  // If rows disappeared send a complete replacement, avoiding a persistent reverse ID index.
  const reset = !previous || [...previous.keys()].some(key => !index.has(key));
  return { revision, base: reset ? null : base!, rows: reset ? [...unique.values()] : changes };
}
