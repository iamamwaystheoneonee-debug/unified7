import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { encryptSecret, decryptSecret } from "./security.js";

export const storageDurable = Boolean(process.env.DATABASE_URL);
let ready = false;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: false }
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
    CREATE TABLE IF NOT EXISTS oauth_flows (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, state TEXT, scopes_json JSONB NOT NULL, resource TEXT, expires_at BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_codes (code TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scopes_json JSONB NOT NULL, resource TEXT, expires_at BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scopes_json JSONB NOT NULL, resource TEXT, expires_at BIGINT NOT NULL, revoked_at BIGINT);
    CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scopes_json JSONB NOT NULL, resource TEXT, expires_at BIGINT NOT NULL, revoked_at BIGINT);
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

export type Provider = "github" | "render" | "google_drive";
export async function addAccount(input: {id:string;provider:Provider;label:string;externalAccountId:string;token:string;scopes:string[]}) {
  await query("INSERT INTO accounts(id,provider,label,external_account_id,encrypted_access_token,scopes_json) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
    [input.id,input.provider,input.label,input.externalAccountId,encryptSecret(input.token),JSON.stringify(input.scopes)]);
}
export async function accounts() {
  return query("SELECT id,provider,label,external_account_id,scopes_json,created_at FROM accounts WHERE disconnected_at IS NULL ORDER BY created_at");
}
export async function accountToken(id:string) {
  const row=await queryOne("SELECT * FROM accounts WHERE id=$1 AND disconnected_at IS NULL",[id]);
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
