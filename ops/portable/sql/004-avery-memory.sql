-- Optional personal context. No ledger or Trust Mesh permissions are granted.
CREATE TABLE IF NOT EXISTS public.unified7_avery_memory (
  owner_tag char(64) PRIMARY KEY CHECK (owner_tag ~ '^[a-f0-9]{64}$'),
  revision bigint NOT NULL CHECK (revision > 0),
  ciphertext text CHECK (ciphertext IS NULL OR length(ciphertext) BETWEEN 128 AND 2000000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.unified7_avery_memory FROM PUBLIC;
