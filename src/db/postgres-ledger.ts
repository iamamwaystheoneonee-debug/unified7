import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EncryptedStorage } from '../lib/encrypted-db.js';
import { TRUST_OPERATIONS, type TrustOperation } from '../lib/transaction-intent.js';

let persistenceHealthy = true;

export function postgresPersistenceHealthy(): boolean {
  return persistenceHealthy;
}

function markPersistenceUnhealthy(): void {
  persistenceHealthy = false;
}

/** Map low-level psql failures to fixed, non-sensitive operational categories. */
export function classifyPostgresFailure(spawnErrorCode: string | undefined, stderr: string, exitCode?: number | null): string {
  if (spawnErrorCode === 'ENOENT') return 'POSTGRES_LEDGER_CLIENT_UNAVAILABLE';
  if (spawnErrorCode === 'ENOTFOUND' || spawnErrorCode === 'EAI_AGAIN') return 'POSTGRES_LEDGER_DNS_FAILED';
  if (spawnErrorCode === 'ECONNREFUSED' || spawnErrorCode === 'ETIMEDOUT' ||
      spawnErrorCode === 'ECONNRESET' || spawnErrorCode === 'EHOSTUNREACH') {
    return 'POSTGRES_LEDGER_CONNECTIVITY_FAILED';
  }
  const sqlState = /\bERROR:\s*([0-9A-Z]{5})(?::|\b)/i.exec(stderr)?.[1]?.toUpperCase();
  if (sqlState) {
    if (sqlState.startsWith('28')) return 'POSTGRES_LEDGER_AUTH_FAILED';
    if (sqlState.startsWith('08') || sqlState === '57P03') return 'POSTGRES_LEDGER_CONNECTIVITY_FAILED';
    if (sqlState === '3D000') return 'POSTGRES_LEDGER_DATABASE_UNAVAILABLE';
    if (['3F000', '42P01', '42703', '42501'].includes(sqlState)) return 'POSTGRES_LEDGER_SCHEMA_INCOMPATIBLE';
    if (sqlState === '42601') return 'POSTGRES_LEDGER_QUERY_INVALID';
    if (sqlState === '57014') return 'POSTGRES_LEDGER_QUERY_TIMEOUT';
    return `POSTGRES_LEDGER_SQLSTATE_${sqlState}`;
  }

  // Prefer sanitized stderr categories over psql's coarse exit code (2 also covers
  // server authentication failures). Never return or log stderr itself.
  const message = stderr.toLowerCase();
  if (/role .+ does not exist/.test(message)) return 'POSTGRES_LEDGER_ROLE_UNKNOWN';
  if (/database .+ does not exist/.test(message)) return 'POSTGRES_LEDGER_DATABASE_UNAVAILABLE';
  if (/no pg_hba.conf entry|not permitted to connect|connection authorization failed/.test(message)) {
    return 'POSTGRES_LEDGER_AUTH_POLICY_DENIED';
  }
  if (/password authentication failed|no password supplied|authentication failed|sasl authentication failed/.test(message)) {
    return 'POSTGRES_LEDGER_AUTH_FAILED';
  }
  if (/ssl error|tls error|certificate verify failed|certificate has expired|no pg_hba.conf entry.*ssl|server does not support ssl/.test(message)) {
    return 'POSTGRES_LEDGER_TLS_FAILED';
  }
  if (/invalid connection option|invalid uri|malformed connection string|could not parse connection string/.test(message)) {
    return 'POSTGRES_LEDGER_CONNECTION_CONFIG_INVALID';
  }
  if (/could not translate host name|name or service not known|temporary failure in name resolution|no address associated/.test(message)) {
    return 'POSTGRES_LEDGER_DNS_FAILED';
  }
  if (/connection refused|connection timed out|timeout expired|network is unreachable|no route to host|could not connect to server|server closed the connection/.test(message)) {
    return 'POSTGRES_LEDGER_CONNECTIVITY_FAILED';
  }
  if (/relation .+ does not exist|schema .+ does not exist|column .+ does not exist|permission denied for (relation|table|schema)/.test(message)) {
    return 'POSTGRES_LEDGER_SCHEMA_INCOMPATIBLE';
  }
  if (exitCode === 2) return 'POSTGRES_LEDGER_CONNECTIVITY_FAILED';
  if (exitCode === 1) return 'POSTGRES_LEDGER_PSQL_CLIENT_FAILED';
  if (exitCode === 3) return 'POSTGRES_LEDGER_SQL_EXECUTION_FAILED';
  return 'POSTGRES_LEDGER_QUERY_FAILED';
}

export function postgresConnectionEnvironment(
  databaseUrl: string,
  baseEnvironment: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error();
  } catch {
    throw new Error('POSTGRES_LEDGER_CONNECTION_CONFIG_INVALID');
  }
  const decode = (value: string): string => {
    try { return decodeURIComponent(value); }
    catch { throw new Error('POSTGRES_LEDGER_CONNECTION_CONFIG_INVALID'); }
  };
  // URI query components use RFC 3986 percent-decoding; '+' is a literal plus, not a space.
  const parameters = new Map<string, string>();
  for (const component of parsed.search.replace(/^\?/, '').split('&')) {
    if (!component) continue;
    const separator = component.indexOf('=');
    const key = decode(separator < 0 ? component : component.slice(0, separator));
    const value = decode(separator < 0 ? '' : component.slice(separator + 1));
    parameters.set(key, value);
  }
  const env: NodeJS.ProcessEnv = { ...baseEnvironment };
  const hasCompleteExplicitLibpqCredentials = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD']
    .every(name => Boolean(baseEnvironment[name]?.trim()));

  // Render may expose a previously validated Neon connection as discrete PG* secrets
  // through a linked environment group while retaining an older direct DATABASE_URL.
  // When the complete credential tuple exists, preserve it as the authoritative source;
  // parsing the URI here would silently overwrite the validated host, role and password.
  if (hasCompleteExplicitLibpqCredentials) {
    env.PGPORT = baseEnvironment.PGPORT?.trim() || '5432';
    env.PGSSLMODE = baseEnvironment.PGSSLMODE?.trim() || 'verify-full';
    env.PGCONNECT_TIMEOUT = baseEnvironment.PGCONNECT_TIMEOUT?.trim() || '5';
    env.PGOPTIONS = [baseEnvironment.PGOPTIONS, '-c statement_timeout=10000'].filter(Boolean).join(' ');
    return env;
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '') || parameters.get('host') || '';
  if (host) env.PGHOST = host;
  const port = parsed.port || parameters.get('port') || baseEnvironment.PGPORT || '5432';
  env.PGPORT = port;
  const databasePath = parsed.pathname.replace(/^\//, '');
  if (parameters.has('dbname')) env.PGDATABASE = parameters.get('dbname') || '';
  else if (databasePath) env.PGDATABASE = decode(databasePath);
  else if (parsed.username) env.PGDATABASE = decode(parsed.username);
  if (parsed.username) env.PGUSER = decode(parsed.username);
  else if (parameters.has('user')) env.PGUSER = parameters.get('user') || '';
  if (parsed.password) env.PGPASSWORD = decode(parsed.password);
  else if (parameters.has('password')) env.PGPASSWORD = parameters.get('password') || '';

  const parameterEnvironment: Record<string, string> = {
    sslmode: 'PGSSLMODE',
    sslrootcert: 'PGSSLROOTCERT',
    sslcert: 'PGSSLCERT',
    sslkey: 'PGSSLKEY',
    sslcrl: 'PGSSLCRL',
    sslcrldir: 'PGSSLCRLDIR',
    application_name: 'PGAPPNAME',
    connect_timeout: 'PGCONNECT_TIMEOUT',
    target_session_attrs: 'PGTARGETSESSIONATTRS',
    channel_binding: 'PGCHANNELBINDING',
    gssencmode: 'PGGSSENCMODE',
    krbsrvname: 'PGKRBSRVNAME',
    service: 'PGSERVICE',
    options: 'PGOPTIONS',
  };
  for (const [parameter, environmentName] of Object.entries(parameterEnvironment)) {
    if (parameters.has(parameter)) env[environmentName] = parameters.get(parameter) || '';
  }
  const databaseOptions = env.PGOPTIONS;
  env.PGOPTIONS = [databaseOptions, '-c statement_timeout=10000'].filter(Boolean).join(' ');
  env.PGCONNECT_TIMEOUT = parameters.get('connect_timeout') || env.PGCONNECT_TIMEOUT || '5';
  return env;
}

/** Build the exact environment shared by ledger and account-preflight psql calls. */
export function postgresPsqlEnvironment(
  databaseUrl: string,
  baseEnvironment: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  const env = postgresConnectionEnvironment(databaseUrl, baseEnvironment);
  delete env.DATABASE_URL;
  return env;
}

export function ledgerSql(sql: string): string {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const connectionEnvironment = databaseUrl
    ? postgresPsqlEnvironment(databaseUrl, process.env)
    : { ...process.env };
  delete connectionEnvironment.DATABASE_URL;
  const result = spawnSync('psql', ['-XqAt', '-w', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate'], {
    input: sql,
    encoding: 'utf8',
    timeout: 15_000,
    maxBuffer: 64 * 1024 * 1024,
    env: connectionEnvironment,
  });
  if (result.error || result.status !== 0) {
    persistenceHealthy = false;
    const code = result.error && 'code' in result.error && typeof result.error.code === 'string'
      ? result.error.code
      : undefined;
    throw new Error(classifyPostgresFailure(code, String(result.stderr || ''), result.status));
  }
  return result.stdout.trim();
}

export class PostgresLedger {
  private revision = '';
  private failed = false;
  private readonly key: string;

  constructor() {
    this.key = String(process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
    if (this.key.length < 32) throw new Error('POSTGRES_LEDGER_ENCRYPTION_KEY_REQUIRED');
  }

  read(): string {
    const row = ledgerSql("SELECT revision || ':' || ciphertext FROM unified7_ledger WHERE singleton;");
    const match = /^([1-9]\d*):([A-Za-z0-9+/=]+)$/.exec(row);
    if (!match) {
      markPersistenceUnhealthy();
      throw new Error('POSTGRES_LEDGER_RESTORE_REQUIRED');
    }
    const plaintext = EncryptedStorage.decrypt(match[2], this.key);
    if (plaintext === null) {
      markPersistenceUnhealthy();
      throw new Error('POSTGRES_LEDGER_DECRYPTION_FAILED');
    }
    this.revision = match[1];
    return plaintext;
  }

  write(plaintext: string): void {
    if (this.failed || !this.revision) throw new Error('POSTGRES_LEDGER_RESTART_REQUIRED');
    const ciphertext = EncryptedStorage.encrypt(plaintext, this.key);
    try {
      // Revision is read from PostgreSQL and validated as digits. Ciphertext is base64.
      const next = ledgerSql(`UPDATE unified7_ledger SET revision = revision + 1,
        ciphertext = '${ciphertext}', updated_at = now()
        WHERE singleton AND revision = ${this.revision} RETURNING revision;`);
      if (!/^[1-9]\d*$/.test(next)) throw new Error('POSTGRES_LEDGER_CONCURRENT_WRITER');
      this.revision = next;
    } catch (error) {
      // A lost acknowledgement may follow a successful commit. Fence further writes.
      this.failed = true;
      markPersistenceUnhealthy();
      throw error;
    }
  }
}

function sessionLiteral(sid: string): string {
  if (!/^sess_[a-f0-9-]{36}$/.test(sid)) throw new Error('INVALID_SESSION_ID');
  return `'${sid}'`;
}

export function postgresSessionRevoked(sid: string): boolean {
  return ledgerSql(`SELECT 1 FROM unified7_revoked_session WHERE sid = ${sessionLiteral(sid)};`) === '1';
}

export function revokePostgresSession(sid: string, expiresAtSeconds: number): boolean {
  if (!Number.isSafeInteger(expiresAtSeconds) || expiresAtSeconds <= 0) throw new Error('INVALID_SESSION_EXPIRY');
  return ledgerSql(`INSERT INTO unified7_revoked_session (sid,expires_at)
    VALUES (${sessionLiteral(sid)},to_timestamp(${expiresAtSeconds}))
    ON CONFLICT DO NOTHING RETURNING 1;`) === '1';
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const TRUST_NONCE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type TrustGrant = {
  id: string;
  subjectId: string;
  provider: string;
  providerConnectionId: string;
  capabilities: TrustOperation[];
  expiresAtSeconds: number;
  actor: string;
};

export type TrustGrantSummary = {
  id: string;
  provider: string;
  providerConnectionId: string;
  capabilities: TrustOperation[];
  state: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  providerPropagation: 'PENDING' | 'DELIVERED' | 'RETRY' | null;
};

export function listTrustGrants(subjectId: string): TrustGrantSummary[] {
  if (!subjectId.trim() || subjectId.length > 255) throw new Error('INVALID_TRUST_GRANT_SUBJECT');
  const rows = ledgerSql(`SELECT COALESCE(json_agg(json_build_object(
      'id',g.id,'provider',g.provider,'providerConnectionId',g.provider_connection_id,
      'capabilities',g.capabilities,'state',g.state,'createdAt',g.created_at,
      'expiresAt',g.expires_at,'revokedAt',g.revoked_at,'providerPropagation',o.state
    ) ORDER BY g.created_at DESC),'[]'::json)::text
    FROM unified7_trust_grant g LEFT JOIN unified7_trust_revocation_outbox o ON o.grant_id=g.id AND o.provider=g.provider
    WHERE g.subject_id=${sqlText(subjectId)};`);
  try {
    const result: unknown = JSON.parse(rows);
    if (!Array.isArray(result)) throw new Error('invalid grant list');
    return result as TrustGrantSummary[];
  } catch {
    throw new Error('TRUST_GRANT_LIST_INVALID');
  }
}

export function createTrustGrant(input: TrustGrant, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!input.id || input.id.length > 128 || !input.subjectId || input.subjectId.length > 255 ||
      !input.provider || input.provider.length > 128 || !input.providerConnectionId || input.providerConnectionId.length > 255 ||
      !input.actor || input.actor.length > 128 || !Number.isSafeInteger(input.expiresAtSeconds) ||
      !Number.isSafeInteger(nowSeconds) || input.expiresAtSeconds <= nowSeconds || input.expiresAtSeconds - nowSeconds > 90 * 86400 ||
      !Array.isArray(input.capabilities) || input.capabilities.length === 0 ||
      input.capabilities.some((capability) => !TRUST_OPERATIONS.includes(capability))) {
    throw new Error('INVALID_TRUST_GRANT');
  }
  const capabilities = sqlText(JSON.stringify([...new Set(input.capabilities)]));
  const result = ledgerSql(`WITH created AS (
    INSERT INTO unified7_trust_grant(id,subject_id,provider,provider_connection_id,capabilities,state,expires_at)
    VALUES (${sqlText(input.id)},${sqlText(input.subjectId)},${sqlText(input.provider)},${sqlText(input.providerConnectionId)},${capabilities}::jsonb,'ACTIVE',to_timestamp(${input.expiresAtSeconds}))
    ON CONFLICT DO NOTHING RETURNING id
  ), audit AS (
    INSERT INTO unified7_trust_grant_audit(grant_id,event_type,actor,details)
    SELECT id,'CREATED',${sqlText(input.actor)},jsonb_build_object('provider',${sqlText(input.provider)},'capabilities',${capabilities}::jsonb) FROM created RETURNING id
  ) SELECT count(*) FROM created;`);
  return result === '1';
}

export function trustGrantAuthorized(input: { id: string; subjectId: string; provider: string; operation: TrustGrant['capabilities'][number] }, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!input.id || !input.subjectId || !input.provider || !TRUST_OPERATIONS.includes(input.operation) || !Number.isSafeInteger(nowSeconds)) return false;
  return ledgerSql(`SELECT 1 FROM unified7_trust_grant WHERE id=${sqlText(input.id)} AND subject_id=${sqlText(input.subjectId)}
    AND provider=${sqlText(input.provider)} AND state='ACTIVE' AND expires_at > to_timestamp(${nowSeconds})
    AND capabilities ? ${sqlText(input.operation)};`) === '1';
}

/** Resolve the grant's exact connected provider account after authorization. */
export function trustGrantProviderConnection(input: { id: string; subjectId: string; provider: string; operation: TrustGrant['capabilities'][number] }, nowSeconds = Math.floor(Date.now() / 1000)): string | null {
  if (!input.id || !input.subjectId || !input.provider || !TRUST_OPERATIONS.includes(input.operation) || !Number.isSafeInteger(nowSeconds)) return null;
  const encoded = ledgerSql(`SELECT encode(convert_to(provider_connection_id,'UTF8'),'base64')
    FROM unified7_trust_grant WHERE id=${sqlText(input.id)} AND subject_id=${sqlText(input.subjectId)}
      AND provider=${sqlText(input.provider)} AND state='ACTIVE' AND expires_at > to_timestamp(${nowSeconds})
      AND capabilities ? ${sqlText(input.operation)};`);
  if (!encoded) return null;
  const connectionId = Buffer.from(encoded, 'base64').toString('utf8');
  return connectionId.length > 0 && connectionId.length <= 255 ? connectionId : null;
}

export function revokeTrustGrant(input: { id: string; subjectId: string; actor: string }): boolean {
  if (!input.id || !input.subjectId || !input.actor || input.actor.length > 128) throw new Error('INVALID_TRUST_GRANT_REVOCATION');
  const id = sqlText(input.id);
  const subjectId = sqlText(input.subjectId);
  const actor = sqlText(input.actor);
  const result = ledgerSql(`WITH revoked AS (
    UPDATE unified7_trust_grant SET state='REVOKED',revoked_at=now(),revoked_by=${actor}
    WHERE id=${id} AND subject_id=${subjectId} AND state='ACTIVE' RETURNING id,provider,provider_connection_id
  ), intent_audit AS (
    INSERT INTO unified7_trust_audit(nonce,event_type,actor,details)
    SELECT nonce,'REVOKED',${actor},jsonb_build_object('grantId',${id})
    FROM unified7_transaction_intent WHERE grant_id IN (SELECT id FROM revoked) AND state IN ('AUTHORIZED','EXECUTING') RETURNING id
  ), grant_audit AS (
    INSERT INTO unified7_trust_grant_audit(grant_id,event_type,actor)
    SELECT id,'REVOKED',${actor} FROM revoked RETURNING id
  ), provider_outbox AS (
    INSERT INTO unified7_trust_revocation_outbox(grant_id,provider,provider_connection_id,state)
    SELECT id,provider,provider_connection_id,'PENDING' FROM revoked ON CONFLICT (grant_id,provider) DO NOTHING RETURNING id
  ) SELECT count(*) FROM revoked;`);
  return result === '1';
}

export type TrustRevocationDelivery = {
  id: number;
  grantId: string;
  provider: string;
  providerConnectionId: string;
  attempt: number;
};

export function claimTrustRevocations(worker: string, limit = 10): TrustRevocationDelivery[] {
  if (!worker || worker.length > 128 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('INVALID_TRUST_REVOCATION_WORKER');
  const result = ledgerSql(`WITH selected AS (
    SELECT id FROM unified7_trust_revocation_outbox WHERE state IN ('PENDING','RETRY')
      AND (lease_until IS NULL OR lease_until < now()) ORDER BY id FOR UPDATE SKIP LOCKED LIMIT ${limit}
  ), claimed AS (
    UPDATE unified7_trust_revocation_outbox o SET state='RETRY',attempt_count=o.attempt_count+1,
      lease_until=now()+interval '120 seconds',updated_at=now()
    FROM selected WHERE o.id=selected.id
    RETURNING o.id,o.grant_id,o.provider,o.provider_connection_id,o.attempt_count
  ), audit AS (
    INSERT INTO unified7_trust_grant_audit(grant_id,event_type,actor,details)
    SELECT grant_id,'REVOKE_DELIVERY_CLAIMED',${sqlText(worker)},jsonb_build_object('outboxId',id,'attempt',attempt_count) FROM claimed RETURNING id
  ) SELECT COALESCE(json_agg(json_build_object('id',id,'grantId',grant_id,'provider',provider,
      'providerConnectionId',provider_connection_id,'attempt',attempt_count)), '[]'::json)::text FROM claimed;`);
  let rows: unknown;
  try { rows = JSON.parse(result); } catch { throw new Error('TRUST_REVOCATION_OUTBOX_INVALID'); }
  if (!Array.isArray(rows)) throw new Error('TRUST_REVOCATION_OUTBOX_INVALID');
  return rows.map((row: any) => ({
    id: Number(row.id), grantId: String(row.grantId), provider: String(row.provider),
    providerConnectionId: String(row.providerConnectionId), attempt: Number(row.attempt),
  }));
}

export function completeTrustRevocation(delivery: TrustRevocationDelivery, worker: string, delivered: boolean): boolean {
  if (!Number.isSafeInteger(delivery.id) || delivery.id < 1 || !Number.isSafeInteger(delivery.attempt) || delivery.attempt < 1 ||
      !worker || worker.length > 128 || typeof delivered !== 'boolean') throw new Error('INVALID_TRUST_REVOCATION_DELIVERY');
  const event = delivered ? 'REVOKE_DELIVERED' : 'REVOKE_DELIVERY_FAILED';
  const nextState = delivered ? 'DELIVERED' : 'RETRY';
  const delaySeconds = Math.min(3600, 2 ** Math.min(delivery.attempt, 11));
  const result = ledgerSql(`WITH completed AS (
    UPDATE unified7_trust_revocation_outbox SET state=${sqlText(nextState)},
      lease_until=${delivered ? 'NULL' : `now()+interval '${delaySeconds} seconds'`},updated_at=now()
    WHERE id=${delivery.id} AND state='RETRY' AND attempt_count=${delivery.attempt} AND lease_until > now()
    RETURNING grant_id,id,attempt_count
  ), audit AS (
    INSERT INTO unified7_trust_grant_audit(grant_id,event_type,actor,details)
    SELECT grant_id,${sqlText(event)},${sqlText(worker)},jsonb_build_object('outboxId',id,'attempt',attempt_count) FROM completed RETURNING id
  ) SELECT count(*) FROM completed;`);
  return result === '1';
}

export type TrustIntentClaim = {
  nonce: string;
  idempotencyKey: string;
  intentHash: string;
  grantId: string;
  subjectId: string;
  provider: string;
  operation: TrustOperation;
  expiresAtSeconds: number;
  actor: string;
};

type TrustIntentClaimResult =
  | { status: 'CLAIMED' | 'RECOVERED'; attempt: number }
  | { status: 'DUPLICATE' | 'CONFLICT' | 'AUTHORIZATION_DENIED' };

export function claimTrustIntent(input: TrustIntentClaim, nowSeconds = Math.floor(Date.now() / 1000)): TrustIntentClaimResult {
  if (!TRUST_NONCE_RE.test(input.nonce) || !/^[A-Za-z0-9_-]{16,128}$/.test(input.idempotencyKey) ||
      !/^[0-9a-f]{64}$/.test(input.intentHash) || !Number.isSafeInteger(input.expiresAtSeconds) || !Number.isSafeInteger(nowSeconds) ||
      input.expiresAtSeconds <= nowSeconds || input.expiresAtSeconds - nowSeconds > 300 ||
      !TRUST_OPERATIONS.includes(input.operation) || !input.grantId || input.grantId.length > 128 ||
      !input.subjectId.trim() || input.subjectId.length > 255 || !input.provider.trim() || input.provider.length > 128 ||
      !input.actor.trim() || input.actor.length > 128) {
    throw new Error('INVALID_TRUST_INTENT_CLAIM');
  }
  const expires = `to_timestamp(${input.expiresAtSeconds})`;
  const nonce = sqlText(input.nonce);
  const key = sqlText(input.idempotencyKey);
  const hash = sqlText(input.intentHash);
  const grantId = sqlText(input.grantId);
  const subject = sqlText(input.subjectId);
  const provider = sqlText(input.provider);
  const operation = sqlText(input.operation);
  const actor = sqlText(input.actor);
  const sql = `WITH inserted AS (
    INSERT INTO unified7_transaction_intent(nonce,idempotency_key,intent_hash,grant_id,provider_connection_id,subject_id,provider,operation,state,authorized_at,expires_at,lease_until,attempt_count)
    SELECT ${nonce}::uuid,${key},${hash},g.id,g.provider_connection_id,${subject},${provider},${operation},'EXECUTING',to_timestamp(${nowSeconds}),${expires},to_timestamp(${nowSeconds + 120}),1
    FROM unified7_trust_grant g WHERE g.id=${grantId} AND g.subject_id=${subject} AND g.provider=${provider}
      AND g.state='ACTIVE' AND g.expires_at > to_timestamp(${nowSeconds}) AND g.capabilities ? ${operation}
    ON CONFLICT DO NOTHING RETURNING nonce,attempt_count
  ), recovered AS (
    UPDATE unified7_transaction_intent SET state='EXECUTING',lease_until=to_timestamp(${nowSeconds + 120}),attempt_count=attempt_count+1,updated_at=now()
    WHERE nonce=${nonce}::uuid AND idempotency_key=${key} AND intent_hash=${hash} AND grant_id=${grantId} AND state='EXECUTING' AND lease_until < to_timestamp(${nowSeconds}) AND expires_at > to_timestamp(${nowSeconds})
    AND EXISTS (SELECT 1 FROM unified7_trust_grant g WHERE g.id=${grantId} AND g.state='ACTIVE' AND g.expires_at > to_timestamp(${nowSeconds}) AND g.capabilities ? ${operation})
    AND NOT EXISTS (SELECT 1 FROM inserted) RETURNING nonce,attempt_count
  ), logged AS (
    INSERT INTO unified7_trust_audit(nonce,event_type,actor,details)
    SELECT nonce,CASE WHEN EXISTS(SELECT 1 FROM inserted) THEN 'EXECUTION_CLAIMED' ELSE 'RETRY_CLAIMED' END,${actor},'{}'::jsonb
    FROM (SELECT nonce FROM inserted UNION ALL SELECT nonce FROM recovered) claimed RETURNING nonce
  )
  SELECT 'CLAIMED:' || attempt_count FROM inserted
  UNION ALL
  SELECT 'RECOVERED:' || attempt_count FROM recovered;`;
  const result = ledgerSql(sql);
  const claim = /^(CLAIMED|RECOVERED):([1-9]\d*)$/.exec(result);
  if (claim) {
    return { status: claim[1] === 'CLAIMED' ? 'CLAIMED' : 'RECOVERED', attempt: Number(claim[2]) };
  }

  // Read with a fresh snapshot after a concurrent insert has finished.
  const status = ledgerSql(`SELECT CASE WHEN EXISTS (
    SELECT 1 FROM unified7_transaction_intent
    WHERE (nonce=${nonce}::uuid OR idempotency_key=${key})
      AND (nonce<>${nonce}::uuid OR idempotency_key<>${key} OR intent_hash<>${hash} OR grant_id<>${grantId})
  ) THEN 'CONFLICT' WHEN NOT EXISTS (
    SELECT 1 FROM unified7_trust_grant WHERE id=${grantId} AND subject_id=${subject} AND provider=${provider}
      AND state='ACTIVE' AND expires_at > to_timestamp(${nowSeconds}) AND capabilities ? ${operation}
  ) THEN 'AUTHORIZATION_DENIED' ELSE 'DUPLICATE' END;`);
  return { status: status === 'CONFLICT' ? 'CONFLICT' : status === 'AUTHORIZATION_DENIED' ? 'AUTHORIZATION_DENIED' : 'DUPLICATE' };
}

export function recordTrustIntentSettlement(input: { nonce: string; attempt: number; providerReference: string; evidence: unknown; actor: string }): void {
  if (!TRUST_NONCE_RE.test(input.nonce) || !Number.isSafeInteger(input.attempt) || input.attempt < 1 || !input.providerReference || input.providerReference.length > 255 || !input.actor || input.actor.length > 128 || input.evidence == null) throw new Error('INVALID_TRUST_SETTLEMENT');
  const nonce = sqlText(input.nonce);
  const reference = sqlText(input.providerReference);
  const actor = sqlText(input.actor);
  const evidenceJson = JSON.stringify(input.evidence);
  const evidence = sqlText(evidenceJson);
  const evidenceHash = sqlText(createHash('sha256').update(evidenceJson).digest('hex'));
  const result = ledgerSql(`WITH settled AS (
    UPDATE unified7_transaction_intent SET state='SETTLED',provider_reference=${reference},settlement_evidence=${evidence}::jsonb,lease_until=NULL,updated_at=now()
    WHERE nonce=${nonce}::uuid AND state='EXECUTING' AND attempt_count=${input.attempt}
      AND lease_until > now() RETURNING nonce
  ), audit AS (
    INSERT INTO unified7_trust_audit(nonce,event_type,actor,evidence_hash,details)
    SELECT nonce,'SETTLED',${actor},${evidenceHash},jsonb_build_object('providerReference',${reference}) FROM settled RETURNING id
  ) SELECT count(*) FROM settled;`);
  if (result !== '1') throw new Error('TRUST_INTENT_NOT_SETTLEABLE');
}

export function recordTrustIntentReview(input: { nonce: string; attempt: number; reason: string; actor: string }): void {
  if (!TRUST_NONCE_RE.test(input.nonce) || !Number.isSafeInteger(input.attempt) || input.attempt < 1 ||
      !input.reason || input.reason.length > 256 || !input.actor || input.actor.length > 128) {
    throw new Error('INVALID_TRUST_INTENT_REVIEW');
  }
  const nonce = sqlText(input.nonce);
  const actor = sqlText(input.actor);
  const reason = sqlText(input.reason);
  const evidenceHash = sqlText(createHash('sha256').update(input.reason).digest('hex'));
  const result = ledgerSql(`WITH reviewed AS (
    UPDATE unified7_transaction_intent SET state='REVIEW',lease_until=NULL,updated_at=now()
    WHERE nonce=${nonce}::uuid AND state='EXECUTING' AND attempt_count=${input.attempt} RETURNING nonce
  ), audit AS (
    INSERT INTO unified7_trust_audit(nonce,event_type,actor,evidence_hash,details)
    SELECT nonce,'REJECTED',${actor},${evidenceHash},jsonb_build_object('reason',${reason}) FROM reviewed RETURNING id
  ) SELECT count(*) FROM reviewed;`);
  if (result !== '1') throw new Error('TRUST_INTENT_NOT_REVIEWABLE');
}
