# Portable platform foundation (draft)
This branch is independent of production recovery. Never use production credentials or records in this environment.

The isolated PostgreSQL service is not yet wired to the application ledger. The alternate Dockerfile is a candidate build, not a validated release. Before building, audit the entire build context for secrets and financial records; use a sanitized checkout only.

Next gates: verify lockfile and container build, inspect existing PostgreSQL adapter and ledger schema, implement synthetic migration and restore tests, then add application compose wiring and cloud infrastructure. Do not deploy or merge before review. No cloud resources are provisioned by this change.
