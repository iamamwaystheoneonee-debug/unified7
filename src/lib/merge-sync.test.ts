import { it, expect } from 'vitest';
import { revisionResponse } from '../../api/sync-revisions';
import { mergeSync } from './merge-sync';

const a = { id:'one', balance:'1' };
const b = { id:'two', balance:'2' };
const page = (base: string | undefined, rows: typeof a[], owner='owner', stream='inventory') =>
  revisionResponse(owner, stream, base, rows);

it('sends only changed records and handles removals with full replacement', () => {
  const initial = mergeSync(undefined, page(undefined,[a,b,a]));
  expect(initial.rows).toEqual([a,b]);
  expect(page(initial.revision,[a,b]).rows).toEqual([]);
  const changed = {...a, balance:'100'};
  const patch = page(initial.revision,[changed,b]);
  expect(patch.rows).toEqual([changed]);
  const updated = mergeSync(initial,patch);
  expect(updated.rows).toEqual([changed,b]);
  const removal = page(updated.revision,[b]);
  expect(removal.base).toBe(null);
  expect(mergeSync(updated,removal).rows).toEqual([b]);
});
it('never applies another account or stream cursor and rejects stale responses', () => {
  const initial = page(undefined,[a]);
  expect(page(initial.revision,[a],'other').base).toBe(null);
  expect(page(initial.revision,[a],'owner','connections').base).toBe(null);
  expect(() => mergeSync(undefined, page(initial.revision,[a,b]))).toThrow('SYNC_CONFLICT');
  expect(() => page(undefined,[a,{...a,balance:'2'}])).toThrow('SYNC_CONFLICT');
  expect(() => mergeSync(undefined,{...initial,rows:[a,a]})).toThrow('SYNC_CONFLICT');
});
