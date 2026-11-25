-- Append-only public-chain observations; separate from the financial ledger.
-- Apply only to the dedicated PostgreSQL database after backup and review.
CREATE TABLE IF NOT EXISTS asset_balance_observations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  chain_id INTEGER NOT NULL CHECK (chain_id IN (1, 10, 42161, 8453)),
  chain_name VARCHAR(64) NOT NULL,
  address_id VARCHAR(256) NOT NULL,
  address VARCHAR(42) NOT NULL,
  asset_symbol VARCHAR(32) NOT NULL,
  asset_key VARCHAR(128) NOT NULL,
  contract_address VARCHAR(42),
  decimals SMALLINT NOT NULL CHECK (decimals BETWEEN 0 AND 255),
  raw_amount TEXT NOT NULL CHECK (raw_amount ~ '^(0|[1-9][0-9]*)$'),
  formatted_amount TEXT NOT NULL,
  block_number BIGINT NOT NULL CHECK (block_number >= 0),
  block_hash VARCHAR(66) NOT NULL,
  block_timestamp BIGINT NOT NULL CHECK (block_timestamp >= 0),
  provider_observed_at TIMESTAMPTZ NOT NULL,
  evidence VARCHAR(32) NOT NULL CHECK (evidence = 'RPC_READ_AT_BLOCK'),
  address_evidence VARCHAR(64) NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT asset_observation_idempotency UNIQUE
    (user_id, chain_id, address_id, asset_key, block_number, block_hash)
);

CREATE INDEX IF NOT EXISTS asset_observations_user_chain_recorded_idx
  ON asset_balance_observations (user_id, chain_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS asset_observations_address_block_idx
  ON asset_balance_observations (chain_id, address, block_number DESC);

-- Enforce tenant scope in PostgreSQL as defense in depth. The application
-- connection must not be a superuser; FORCE also applies policy to table owner.
ALTER TABLE asset_balance_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_balance_observations FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = current_schema()
      AND tablename = 'asset_balance_observations'
      AND policyname = 'asset_observations_tenant_isolation'
  ) THEN
    CREATE POLICY asset_observations_tenant_isolation
      ON asset_balance_observations
      USING (user_id = current_setting('app.user_id', true))
      WITH CHECK (user_id = current_setting('app.user_id', true));
  END IF;
END
$$;

-- Enforce append-only behavior at the database boundary. Application code and
-- accidental maintenance queries cannot rewrite or erase historical evidence.
CREATE OR REPLACE FUNCTION prevent_asset_balance_observation_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ASSET_OBSERVATIONS_APPEND_ONLY'
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS asset_balance_observations_no_mutation
  ON asset_balance_observations;

CREATE TRIGGER asset_balance_observations_no_mutation
  BEFORE UPDATE OR DELETE ON asset_balance_observations
  FOR EACH ROW
  EXECUTE FUNCTION prevent_asset_balance_observation_mutation();
