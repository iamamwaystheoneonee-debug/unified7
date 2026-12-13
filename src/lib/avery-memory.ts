import { createHmac } from 'node:crypto';
import { EncryptedStorage } from './encrypted-db.js';
import { ledgerSql } from '../db/postgres-ledger.js';

type Turn = { message: string; reply: string };
type History = { revision: string; turns: Turn[] };

function context(owner: string) {
  const key = (process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  if (process.env.SOVEREIGN_LEDGER_BACKEND !== 'postgres' || key.length < 32 ||
      typeof owner !== 'string' || !owner.trim() || owner.length > 255) throw Error('AVERY_MEMORY_UNAVAILABLE');
  const derive = (usage: string) => createHmac('sha256',key).update('unified7/avery/v1/' + usage + '/' + owner).digest('hex');
  return { tag: derive('owner'), secret: derive('context') };
}

export function readMemory(owner: string): History {
  const { tag, secret } = context(owner);
  const row = ledgerSql("SELECT revision || ':' || coalesce(ciphertext,'') FROM public.unified7_avery_memory WHERE owner_tag='" + tag + "';");
  if (!row) return {revision:'0', turns:[]};
  const match = /^([1-9][0-9]*):([A-Za-z0-9+/=]*)$/.exec(row);
  if (!match) throw Error('AVERY_MEMORY_INVALID');
  if (!match[2]) return {revision:match[1], turns:[]};
  const decoded = EncryptedStorage.decrypt(match[2],secret);
  if (!decoded) throw Error('AVERY_MEMORY_INVALID');
  const value = JSON.parse(decoded);
  if (value.revision !== match[1] || !Array.isArray(value.turns) || value.turns.length > 8 ||
      value.turns.some((t: Turn) => typeof t?.message !== 'string' || typeof t?.reply !== 'string' ||
        t.message.length > 4000 || t.reply.length > 8000)) throw Error('AVERY_MEMORY_INVALID');
  return value;
}

export function appendMemory(owner: string, expected: string, turn: Turn): boolean {
  const { tag, secret } = context(owner);
  const previous = readMemory(owner);
  if (previous.revision !== expected) return false;
  if (!turn.message.trim() || !turn.reply.trim() || turn.message.length > 4000 || turn.reply.length > 8000) return false;
  const revision = (BigInt(previous.revision) + 1n).toString();
  const encrypted = EncryptedStorage.encrypt(JSON.stringify({revision, turns:[...previous.turns.slice(-7),turn]}),secret);
  if (!/^[A-Za-z0-9+/=]+$/.test(encrypted)) throw Error('AVERY_MEMORY_INVALID');
  // A concurrent clear or newer reply must never be undone by an old response.
  const query = expected === '0'
    ? "INSERT INTO public.unified7_avery_memory(owner_tag,revision,ciphertext) VALUES ('"+tag+"',1,'"+encrypted+"') ON CONFLICT DO NOTHING RETURNING revision;"
    : "UPDATE public.unified7_avery_memory SET revision=revision+1,updated_at=now(),ciphertext='"+encrypted+"' WHERE owner_tag='"+tag+"' AND revision="+previous.revision+" RETURNING revision;";
  return ledgerSql(query) === revision;
}

export function clearMemory(owner: string) {
  const { tag } = context(owner);
  ledgerSql("INSERT INTO public.unified7_avery_memory(owner_tag,revision,ciphertext) VALUES ('"+tag+"',1,NULL) ON CONFLICT(owner_tag) DO UPDATE SET ciphertext=NULL,updated_at=now(),revision=unified7_avery_memory.revision+1;");
}
