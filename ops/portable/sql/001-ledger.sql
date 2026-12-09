CREATE TABLE IF NOT EXISTS unified7_ledger (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL CHECK (revision > 0),
  ciphertext text NOT NULL CHECK (length(ciphertext) > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS unified7_revoked_session (
  sid text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
