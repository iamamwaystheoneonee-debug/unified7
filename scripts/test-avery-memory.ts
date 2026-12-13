// Run only against a fresh, isolated loopback CircleCI test database.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ledgerSql } from '../src/db/postgres-ledger.js';
import { appendMemory, clearMemory, readMemory } from '../src/lib/avery-memory.js';

const db = 'unified7_portable_test_memory';
assert.equal(process.env.PGHOST, '127.0.0.1');
assert.equal(process.env.PGDATABASE, db);
assert.equal(process.env.PGUSER, 'postgres');
assert.equal(process.env.PGPASSWORD, 'portable-test-only');
assert.equal(process.env.PGPORT || '5432', '5432');
for (const name of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE']) assert.ok(!process.env[name]);
process.env.SOVEREIGN_LEDGER_BACKEND = 'postgres';
process.env.SOVEREIGN_DB_ENCRYPTION_KEY = randomBytes(32).toString('hex');
assert.equal(ledgerSql('SELECT current_database()'), db);
assert.equal(ledgerSql("SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace"), '0');
ledgerSql(readFileSync(new URL('../ops/portable/sql/004-avery-memory.sql', import.meta.url),'utf8'));
const table = 'public.unified7_avery_memory';
const a = 'fixture-a-' + randomUUID();
const b = 'fixture-b-' + randomUUID();
const first = { message: 'synthetic-message-' + randomUUID(), reply: 'synthetic-reply-' + randomUUID() };
const second = { message: 'unrelated-fixture', reply: 'synthetic-private-context' };
assert.throws(() => readMemory(' '), /AVERY_MEMORY_UNAVAILABLE/);
assert.deepEqual(readMemory(a), {revision:'0',turns:[]});
assert.equal(appendMemory(a,'0',first),true);
assert.equal(appendMemory(a,'0',second),false);
assert.deepEqual(readMemory(a), {revision:'1',turns:[first]});
assert.deepEqual(readMemory(b), {revision:'0',turns:[]});
const row = ledgerSql(`SELECT owner_tag||':'||ciphertext FROM ${table}`);
assert.ok(/^[a-f0-9]{64}:[a-zA-Z0-9+/=]{128,}$/.test(row));
for (const value of [a,first.message,first.reply]) assert.ok(!row.includes(value));
const [tag,encrypted] = row.split(':');
assert.equal(appendMemory(b,'0',second),true);
assert.deepEqual(readMemory(b).turns,[second]);
// A valid ciphertext from another owner at the same revision must not decrypt.
ledgerSql(`UPDATE ${table} SET ciphertext='${encrypted}' WHERE owner_tag<>'${tag}'`);
assert.throws(() => readMemory(b),/AVERY_MEMORY_INVALID/);
clearMemory(b);
assert.equal(appendMemory(b,'2',second),true);
const stale = readMemory(a).revision;
clearMemory(a);
assert.deepEqual(readMemory(a),{revision:'2',turns:[]});
assert.equal(ledgerSql(`SELECT count(*) FROM ${table} WHERE owner_tag='${tag}' AND ciphertext IS NULL`),'1');
assert.equal(appendMemory(a,stale,first),false);
assert.equal(appendMemory(a,'0',first),false);
assert.deepEqual(readMemory(b),{revision:'3',turns:[second]});
assert.equal(appendMemory(a,'2',{message:'x'.repeat(4001),reply:'no'}),false);
assert.equal(appendMemory(a,'2',{message:'no',reply:'x'.repeat(8001)}),false);
for (let i=0;i<9;i++) {
  assert.equal(appendMemory(a,String(2+i),{message:'turn-'+i,reply:'answer-'+i}),true);
}
const history = readMemory(a);
assert.equal(history.revision,'11');
assert.deepEqual(history.turns.map(t=>t.message), Array.from({length:8},(_,i)=>'turn-'+(i+1)));
// Detect rollback of a previously valid ciphertext under a newer revision.
ledgerSql(`UPDATE ${table} SET ciphertext='${encrypted}' WHERE owner_tag='${tag}'`);
assert.throws(() => readMemory(a),/AVERY_MEMORY_INVALID/);
assert.deepEqual(readMemory(b).turns,[second]);
const empty = 'fixture-empty-' + randomUUID();
clearMemory(empty);
assert.equal(appendMemory(empty,'0',first),false);
assert.deepEqual(readMemory(empty),{revision:'1',turns:[]});
console.log('Avery isolated memory, encrypted storage, revision fences, owner binding and retention passed');
