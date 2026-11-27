import Database from "better-sqlite3";
import { encryptSecret, decryptSecret } from "./security.js";

const dbPath = process.env.HUB_DATABASE_PATH || "/var/data/unified-hub.sqlite";
export const storageDurable = !dbPath.startsWith("/tmp/") && dbPath !== ":memory:";
export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK(provider IN ('github','render','google_drive')),
  label TEXT NOT NULL,
  external_account_id TEXT NOT NULL,
  encrypted_access_token TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  disconnected_at TEXT
);
CREATE INDEX IF NOT EXISTS accounts_provider_idx ON accounts(provider);
CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, client_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_flows (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, state TEXT, scopes_json TEXT NOT NULL, resource TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_codes (code TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scopes_json TEXT NOT NULL, resource TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scopes_json TEXT NOT NULL, resource TEXT, expires_at INTEGER NOT NULL, revoked_at INTEGER);
CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scopes_json TEXT NOT NULL, resource TEXT, expires_at INTEGER NOT NULL, revoked_at INTEGER);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);
const insertAccount = db.prepare(`INSERT INTO accounts(id,provider,label,external_account_id,encrypted_access_token,scopes_json) VALUES(?,?,?,?,?,?)`);
const listAccounts = db.prepare(`SELECT id,provider,label,external_account_id,scopes_json,created_at FROM accounts WHERE disconnected_at IS NULL ORDER BY created_at`);
const getAccount = db.prepare(`SELECT * FROM accounts WHERE id=? AND disconnected_at IS NULL`);
const disconnect = db.prepare(`UPDATE accounts SET disconnected_at=CURRENT_TIMESTAMP, encrypted_access_token='' WHERE id=? AND disconnected_at IS NULL`);
const auditInsert = db.prepare(`INSERT INTO audit_log(account_id,actor,action,outcome,metadata_json) VALUES(?,?,?,?,?)`);
export type Provider = "github" | "render" | "google_drive";
export function addAccount(input: {id:string;provider:Provider;label:string;externalAccountId:string;token:string;scopes:string[]}) {
  insertAccount.run(input.id,input.provider,input.label,input.externalAccountId,encryptSecret(input.token),JSON.stringify(input.scopes));
}
export function accounts() { return listAccounts.all(); }
export function accountToken(id:string) {
  const row = getAccount.get(id) as any;
  if (!row) throw new Error("ACCOUNT_NOT_FOUND");
  return { provider: row.provider as Provider, token: decryptSecret(row.encrypted_access_token), label: row.label, externalAccountId: row.external_account_id };
}
export function disconnectAccount(id:string) { return disconnect.run(id).changes === 1; }
export function audit(accountId:string|null,actor:string,action:string,outcome:string,metadata:Record<string,unknown>={}) {
  auditInsert.run(accountId,actor,action,outcome,JSON.stringify(metadata));
}
