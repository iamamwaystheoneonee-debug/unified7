import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { encryptSecret, decryptSecret } from "./security.js";

export const storageDurable = Boolean(process.env.DATABASE_URL);
let ready = false;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: true }
});

export async function initStore(): Promise<boolean> {
  if (!storageDurable) return false;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL CHECK(provider IN ('github','render','google_drive')),
      label TEXT NOT NULL,
      external_account_id TEXT NOT NULL,
      encrypted_access_token TEXT NOT NULL,
      scopes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      disconnected_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS accounts_provider_idx ON accounts(provider);
    CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, client_json JSONB NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_account_grants (client_id TEXT NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(client_id,account_id));
    CREATE TABLE IF NOT EXISTS oauth_flows (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, state TEXT, scopes_json JSONB NOT NULL, resource TEXT, expires_at BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_codes (code TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scopes_json JSONB NOT NULL, resource TEXT, expires_at BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scopes_json JSONB NOT NULL, resource TEXT, family_id TEXT, expires_at BIGINT NOT NULL, revoked_at BIGINT);
    CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scopes_json JSONB NOT NULL, resource TEXT, family_id TEXT, expires_at BIGINT NOT NULL, revoked_at BIGINT);
    ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS family_id TEXT;
    ALTER TABLE oauth_refresh_tokens ADD COLUMN IF NOT EXISTS family_id TEXT;
    CREATE INDEX IF NOT EXISTS oauth_tokens_family_idx ON oauth_tokens(family_id);
    CREATE INDEX IF NOT EXISTS oauth_refresh_tokens_family_idx ON oauth_refresh_tokens(family_id);
    CREATE TABLE IF NOT EXISTS audit_log (
      id BIGSERIAL PRIMARY KEY,
      account_id TEXT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      outcome TEXT NOT NULL,
      metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query("SELECT 1");
  ready = true;
  return true;
}

export function isStoreReady(): boolean { return ready; }

export async function queryOne<T extends QueryResultRow = any>(sql:string, values:unknown[]=[]):Promise<T|undefined> {
  if (!ready) throw new Error("DURABLE_DATABASE_NOT_READY");
  const result=await pool.query<T>(sql,values);
  return result.rows[0];
}

export async function query<T extends QueryResultRow = any>(sql:string, values:unknown[]=[]):Promise<T[]> {
  if (!ready) throw new Error("DURABLE_DATABASE_NOT_READY");
  const result=await pool.query<T>(sql,values);
  return result.rows;
}

export async function transaction<T>(work:(client:PoolClient)=>Promise<T>):Promise<T> {
  if (!ready) throw new Error("DURABLE_DATABASE_NOT_READY");
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const result=await work(client);
    await client.query("COMMIT");
    return result;
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type Provider = "github" | "render" | "google_drive";
export async function addAccount(input: {id:string;provider:Provider;label:string;externalAccountId:string;token:string;scopes:string[]}) {
  await query("INSERT INTO accounts(id,provider,label,external_account_id,encrypted_access_token,scopes_json) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
    [input.id,input.provider,input.label,input.externalAccountId,encryptSecret(input.token),JSON.stringify(input.scopes)]);
}
export async function accounts() {
  return query("SELECT id,provider,label,external_account_id,scopes_json,created_at FROM accounts WHERE disconnected_at IS NULL ORDER BY created_at");
}
export async function accountsForClient(clientId:string) {
  return query("SELECT a.id,a.provider,a.label,a.external_account_id,a.scopes_json,a.created_at FROM accounts a INNER JOIN oauth_account_grants g ON g.account_id=a.id WHERE g.client_id=$1 AND a.disconnected_at IS NULL ORDER BY a.created_at",[clientId]);
}
export async function setClientAccountGrants(clientId:string, accountIds:string[]) {
  if (!ready) throw new Error("DURABLE_DATABASE_NOT_READY");
  const ids=[...new Set(accountIds)];
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const selected=await client.query("SELECT id FROM accounts WHERE id=ANY($1::text[]) AND disconnected_at IS NULL",[ids]);
    if(selected.rowCount!==ids.length) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query("DELETE FROM oauth_account_grants WHERE client_id=$1 AND NOT (account_id=ANY($2::text[]))",[clientId,ids]);
    if(ids.length) await client.query("INSERT INTO oauth_account_grants(client_id,account_id) SELECT $1,UNNEST($2::text[]) ON CONFLICT DO NOTHING",[clientId,ids]);
    await client.query("COMMIT");
    return true;
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>undefined);
    throw error;
  } finally {
    client.release();
  }
}
export async function accountToken(id:string, clientId:string) {
  const row=await queryOne("SELECT a.* FROM accounts a INNER JOIN oauth_account_grants g ON g.account_id=a.id WHERE a.id=$1 AND g.client_id=$2 AND a.disconnected_at IS NULL",[id,clientId]);
  if (!row) throw new Error("ACCOUNT_NOT_FOUND");
  return { provider: row.provider as Provider, token: decryptSecret(row.encrypted_access_token), label: row.label, externalAccountId: row.external_account_id };
}
export async function disconnectAccount(id:string) {
  const rows=await query("UPDATE accounts SET disconnected_at=NOW(), encrypted_access_token='' WHERE id=$1 AND disconnected_at IS NULL RETURNING id",[id]);
  return rows.length===1;
}
export async function audit(accountId:string|null,actor:string,action:string,outcome:string,metadata:Record<string,unknown>={}) {
  await query("INSERT INTO audit_log(account_id,actor,action,outcome,metadata_json) VALUES($1,$2,$3,$4,$5::jsonb)",
    [accountId,actor,action,outcome,JSON.stringify(metadata)]);
}
