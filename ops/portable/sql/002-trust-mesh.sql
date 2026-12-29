CREATE TABLE IF NOT EXISTS unified7_trust_grant (
  id text PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 128),
  subject_id text NOT NULL CHECK (length(subject_id) BETWEEN 1 AND 255),
  provider text NOT NULL CHECK (length(provider) BETWEEN 1 AND 128),
  provider_connection_id text NOT NULL CHECK (length(provider_connection_id) BETWEEN 1 AND 255),
  capabilities jsonb NOT NULL CHECK (jsonb_typeof(capabilities) = 'array'),
  state text NOT NULL CHECK (state IN ('ACTIVE','REVOKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by text,
  CHECK ((state = 'REVOKED') = (revoked_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS unified7_transaction_intent (
  nonce uuid PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  intent_hash char(64) NOT NULL CHECK (intent_hash ~ '^[0-9a-f]{64}$'),
  grant_id text NOT NULL REFERENCES unified7_trust_grant(id),
  provider_connection_id text NOT NULL,
  subject_id text NOT NULL,
  provider text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('deposit','withdraw','swap','trade','supply','repay','bridge','send','receive','buy','sell','cashout')),
  state text NOT NULL CHECK (state IN ('AUTHORIZED','EXECUTING','SETTLED','FAILED','REVIEW','REVOKED')),
  authorized_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  lease_until timestamptz,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  provider_reference text,
  settlement_evidence jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'SETTLED') = (settlement_evidence IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS unified7_trust_audit (
  id bigserial PRIMARY KEY,
  nonce uuid NOT NULL REFERENCES unified7_transaction_intent(nonce),
  event_type text NOT NULL CHECK (event_type IN ('AUTHORIZED','EXECUTION_CLAIMED','RETRY_CLAIMED','SETTLED','FAILED','REVOKED','REJECTED')),
  event_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  evidence_hash char(64) CHECK (evidence_hash IS NULL OR evidence_hash ~ '^[0-9a-f]{64}$'),
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS unified7_trust_grant_audit (
  id bigserial PRIMARY KEY,
  grant_id text NOT NULL REFERENCES unified7_trust_grant(id),
  event_type text NOT NULL CHECK (event_type IN ('CREATED','REVOKED','REVOKE_DELIVERY_CLAIMED','REVOKE_DELIVERED','REVOKE_DELIVERY_FAILED')),
  event_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS unified7_trust_revocation_outbox (
  id bigserial PRIMARY KEY,
  grant_id text NOT NULL REFERENCES unified7_trust_grant(id),
  provider text NOT NULL,
  provider_connection_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('PENDING','DELIVERED','RETRY')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (grant_id, provider)
);

CREATE INDEX IF NOT EXISTS unified7_transaction_intent_recovery
  ON unified7_transaction_intent (lease_until) WHERE state = 'EXECUTING';
CREATE INDEX IF NOT EXISTS unified7_transaction_intent_grant_state
  ON unified7_transaction_intent (grant_id, state);
CREATE INDEX IF NOT EXISTS unified7_trust_audit_nonce_time
  ON unified7_trust_audit (nonce, event_at);
