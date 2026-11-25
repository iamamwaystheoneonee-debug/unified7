-- Durable per-user asset synchronization queue. This table is separate from
-- financial ledger/transactions and contains no credentials or signing material.
CREATE TABLE IF NOT EXISTS asset_sync_jobs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  job_type VARCHAR(32) NOT NULL CHECK (job_type = 'ASSET_SCAN'),
  dedupe_key VARCHAR(160) NOT NULL,
  requested_chains INTEGER[] NOT NULL CHECK (
    cardinality(requested_chains) > 0 AND requested_chains <@ ARRAY[1,10,42161,8453]::INTEGER[]
  ),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','RUNNING','SUCCEEDED','FAILED','DEAD')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 8 CHECK (max_attempts BETWEEN 1 AND 20),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lease_owner VARCHAR(128),
  lease_expires_at TIMESTAMPTZ,
  checkpoint JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_error_code VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT asset_sync_job_dedupe UNIQUE (user_id, dedupe_key),
  CONSTRAINT asset_sync_job_lease_consistency CHECK (
    (status = 'RUNNING' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR status <> 'RUNNING'
  )
);

CREATE INDEX IF NOT EXISTS asset_sync_jobs_claim_idx
  ON asset_sync_jobs (user_id, status, available_at, created_at);

ALTER TABLE asset_sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_sync_jobs FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = current_schema()
      AND tablename = 'asset_sync_jobs' AND policyname = 'asset_sync_jobs_tenant_isolation'
  ) THEN
    CREATE POLICY asset_sync_jobs_tenant_isolation ON asset_sync_jobs
      USING (user_id = current_setting('app.user_id', true))
      WITH CHECK (user_id = current_setting('app.user_id', true));
  END IF;
END
$$;
