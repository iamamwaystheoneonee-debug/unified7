-- UNIFIED7 encrypted snapshot persistence.
-- Apply only after a verified backup and an approved migration window.
-- The application never stores plaintext financial snapshots in this table.
CREATE TABLE IF NOT EXISTS unified7_ledger_snapshots (
  namespace TEXT PRIMARY KEY,
  revision BIGINT NOT NULL CHECK (revision >= 1),
  encrypted_payload TEXT NOT NULL,
  payload_sha256 CHAR(64) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS unified7_ledger_snapshots_updated_at_idx
  ON unified7_ledger_snapshots (updated_at DESC);

COMMENT ON TABLE unified7_ledger_snapshots IS
  'Encrypted UNIFIED7 ledger snapshots; application-level AES-256-GCM encryption and SHA-256 integrity check.';
