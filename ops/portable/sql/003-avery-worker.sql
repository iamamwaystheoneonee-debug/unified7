-- Apply atomically after 002-trust-mesh.sql. A backend worker must use a
-- NOSUPERUSER NOBYPASSRLS role with SELECT on the two Trust Mesh tables and
-- SELECT/INSERT/UPDATE only on this queue. Never expose this role to clients.
-- Use the authenticated Trust Mesh subject for tenant_id. Each job references
-- an accepted intent. It cannot create, authorize or execute an intent.
CREATE TABLE public.unified7_avery_job (
  tenant_id text NOT NULL CHECK (length(tenant_id) BETWEEN 1 AND 128),
  job_id uuid NOT NULL,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('status','summarize')),
  -- Opaque pointer only. Never store prompts, tokens, balances or raw results here.
  intent_nonce uuid NOT NULL REFERENCES public.unified7_transaction_intent(nonce),
  result_ref uuid,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','leased','completed','dead')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  eligible_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,job_id),
  UNIQUE (tenant_id,request_id),
  CHECK ((state='leased')=(lease_token IS NOT NULL)),
  CHECK ((state='leased')=(lease_until IS NOT NULL)),
  CHECK ((state='completed')=(result_ref IS NOT NULL)),
  CHECK (state <> 'leased' OR attempts>0)
);
REVOKE ALL ON public.unified7_avery_job FROM PUBLIC;
CREATE INDEX unified7_avery_ready ON public.unified7_avery_job
  (tenant_id,intent_nonce,eligible_at,created_at,job_id) WHERE state='queued';
CREATE INDEX unified7_avery_expired ON public.unified7_avery_job
  (tenant_id,intent_nonce,lease_until) WHERE state='leased';
ALTER TABLE public.unified7_avery_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unified7_avery_job FORCE ROW LEVEL SECURITY;
CREATE POLICY unified7_avery_tenant ON public.unified7_avery_job
  USING (tenant_id=current_setting('unified7.avery_tenant',true)
    AND EXISTS (
      SELECT 1 FROM public.unified7_transaction_intent i
      JOIN public.unified7_trust_grant g ON g.id=i.grant_id
        AND g.subject_id=i.subject_id AND g.provider=i.provider
        AND g.provider_connection_id=i.provider_connection_id
      WHERE i.nonce=intent_nonce AND i.subject_id=tenant_id
        AND i.state <> 'REVOKED' AND i.expires_at>statement_timestamp()
        AND g.state='ACTIVE' AND g.expires_at>statement_timestamp()
        AND g.capabilities ? i.operation
    ));
-- With no explicit WITH CHECK, PostgreSQL applies this USING expression to
-- both existing and proposed rows for an ALL policy.
