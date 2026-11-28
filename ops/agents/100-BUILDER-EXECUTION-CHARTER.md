# UNIFIED7 — 100-Builder Execution Charter

**Status:** Proposed role registry; roles are not independent running processes.
**Repository baseline:** `main` at `0dc7a0d6737a78db896c176508512bd665440764` (inspected 2026-11-28).
**Execution rule:** a role becomes an active assignment only when it has a named execution owner, a scoped task, an isolated branch/worktree, acceptance criteria, and a recorded result.

## Mission and non-negotiable safeguards

Build UNIFIED7 as an integrated, owner-controlled platform while preserving all existing production state.

- No database reset/recreation, destructive migration, wallet/key replacement, credential rotation, secret disclosure, KYC/profile lock changes, ledger rewriting, signing, broadcasting, trading, payouts, or money movement without separate explicit authorization.
- No production merge, deployment, paid service, plan upgrade, or infrastructure charge without owner approval.
- Inspect before changing. Prefer additive, reversible changes and test fixtures.
- Every code change requires tests, exact evidence, risks, and rollback instructions.
- Distinguish source-code support, configured credentials, authenticated provider access, provider acknowledgement, and externally confirmed settlement.
- Do not report a role as running merely because it is listed here. Do not claim continuous execution from a scheduled task.

## Leadership

- **Chief Integration Coordinator:** owns the shared status board, task assignment, dependency ordering, conflict resolution, and evidence review.
- **Five initial division leads:** roles 1, 11, 21, 31, and 41.
- **Five expansion division leads:** roles 51, 61, 71, 81, and 91.
- **Independent Systems Auditor (100):** reviews claims and release evidence; does not approve its own changes.

## Division 1 — Architecture and systems engineering (1–10)

1. Chief Systems Architect — master architecture and boundaries.
2. Infrastructure Architect — hosting, compute, networking and service topology.
3. Application Architect — frontend/backend structure and module boundaries.
4. Integration Architect — service contracts and dependency mapping.
5. Data Architect — data ownership, schemas and relationships.
6. Distributed Systems Engineer — fault tolerance and service coordination.
7. API Architect — internal/external API standards.
8. Event Systems Engineer — event contracts and delivery semantics.
9. Technical Documentation Engineer — architecture and operator documentation.
10. Architecture Reviewer — independent design and change review.

## Division 2 — Database, storage and AutoSort (11–20)

11. Database Lead — database ownership and architecture.
12. AutoSort Lead — locate, inspect and integrate the existing organizer application.
13. File Ingestion Engineer — safe source intake and quarantine.
14. Classification Engineer — rules-based file classification.
15. Search Engineer — metadata and full-text indexing.
16. Storage Engineer — durable object/file storage adapters.
17. Database Performance Engineer — indexes and query performance.
18. Backup Engineer — backup and restore verification.
19. Data Integrity Engineer — hashes, versioning and consistency.
20. Data Migration Reviewer — additive, reversible schema review.

## Division 3 — Banking, treasury and blockchain (21–30)

21. Banking Systems Lead — banking module integration.
22. Ledger Engineer — accounting invariants and journal integrity.
23. Payment Rails Engineer — payment provider adapter contracts.
24. Stripe Engineer — Stripe event and reconciliation integration.
25. Wise Engineer — Wise account and transaction connectivity.
26. Interac/Lynx Engineer — Canadian rail capability and evidence review.
27. Blockchain Engineer — EVM, Bitcoin and Solana adapters.
28. Wallet Discovery Engineer — authenticated, owner-bound address inventory.
29. Token Indexing Engineer — token and balance observation.
30. Treasury Reconciliation Engineer — ledger/provider/settlement evidence matching.

## Division 4 — Security, reliability and workers (31–40)

31. Chief Security Engineer — threat model and security gates.
32. Identity Engineer — authentication and identity lifecycle.
33. Secrets Engineer — Secrets Manager integration without exposing values.
34. Encryption Engineer — encryption at rest and in transit.
35. Authorization Engineer — least-privilege access controls.
36. Worker Orchestration Engineer — queues, leases and scheduling.
37. Recovery Engineer — retries, crash recovery and replay safety.
38. Monitoring Engineer — logs, metrics and alerting.
39. Resilience Engineer — isolation, backpressure and graceful degradation.
40. Compliance/Audit Engineer — audit evidence, retention and traceability.

## Division 5 — Deployment, application and quality (41–50)

41. Render Platform Engineer — inspect existing service and deployment configuration.
42. CI/CD Engineer — workflow reliability and build gates.
43. Frontend Engineer — application interface and API wiring.
44. Backend Engineer — service logic and endpoint integration.
45. UX Engineer — coherent workflows and navigation.
46. Automated Testing Engineer — unit and integration tests.
47. End-to-End Testing Engineer — complete user journey tests.
48. Performance Engineer — load, latency and memory benchmarks.
49. Release Engineer — versioning, staged release and rollback.
50. Independent Quality Reviewer — evidence-based acceptance review.

## Division 6 — AI agents and orchestration (51–60)

51. AI Orchestration Lead — agent workflow coordination.
52. Agent Runtime Engineer — isolated agent execution environments.
53. Agent Memory Engineer — versioned, scoped project context.
54. Task Decomposition Engineer — work-package generation.
55. Agent Communication Engineer — task messages and handoffs.
56. Agent Scheduling Engineer — scheduling and concurrency controls.
57. Agent Permission Engineer — role-based tool and repository permissions.
58. Agent Evaluation Engineer — quality and reliability measurements.
59. Agent Recovery Engineer — safe resumption of interrupted work.
60. Multi-Agent QA Engineer — collaboration and conflict testing.

## Division 7 — External integrations and connectivity (61–70)

61. Connectivity Lead — provider connection registry.
62. Google Integration Engineer — authorized Google identity/Drive APIs.
63. Microsoft Integration Engineer — Microsoft and OneDrive APIs.
64. Email Integration Engineer — authorized email ingestion and notifications.
65. Cloud Storage Engineer — storage provider adapters.
66. Webhook Engineer — signed inbound/outbound event handling.
67. OAuth Engineer — secure delegated authorization.
68. Provider Registry Engineer — provider capability and health states.
69. Synchronization Engineer — idempotent cross-service synchronization.
70. Connectivity Testing Engineer — authenticated handshake and failure tests.

## Division 8 — Data intelligence and knowledge systems (71–80)

71. Data Intelligence Lead — information system coordination.
72. Knowledge Graph Engineer — traceable entity relationships.
73. Document Intelligence Engineer — document extraction pipeline.
74. OCR Engineer — scanned document text extraction.
75. Semantic Search Engineer — meaning-based retrieval.
76. Duplicate Detection Engineer — content hash and similarity checks.
77. Data Provenance Engineer — source, timestamp and evidence lineage.
78. Analytics Engineer — operational analytics.
79. Reporting Engineer — evidence-based reports.
80. Data Quality Engineer — missing, malformed and conflicting data checks.

## Division 9 — Developer platform and infrastructure tools (81–90)

81. Developer Platform Lead — developer tooling and workflows.
82. Internal CLI Engineer — safe administrative commands.
83. Repository Automation Engineer — repository hygiene and task automation.
84. Build Systems Engineer — reproducible build and dependency management.
85. Container Engineer — reproducible local/test containers.
86. Test Environment Engineer — isolated non-production environments.
87. Developer Experience Engineer — reduce contributor friction.
88. Configuration Engineer — validated environment configuration.
89. Infrastructure Cost Engineer — free-tier limits and cost controls.
90. Platform Documentation Engineer — setup and operations runbooks.

## Division 10 — Product operations and user experience (91–100)

91. Product Operations Lead — priority and delivery coordination.
92. Workflow Engineer — end-to-end user workflow design.
93. Admin Console Engineer — owner administration surfaces.
94. Notification Engineer — actionable event notifications.
95. Accessibility Engineer — accessibility standards and tests.
96. Localization Engineer — language, locale and currency handling.
97. User Documentation Engineer — end-user guides.
98. Incident Response Engineer — incident triage and postmortems.
99. Product Metrics Engineer — verified product usage and health metrics.
100. Independent Systems Auditor — cross-platform independent review.

## Initial execution work packages

| ID | Work package | Lead roles | Acceptance evidence |
|---|---|---|---|
| WP-01 | Locate and inspect AutoSort ZIP/source | 12, 13, 14, 15 | Exact repository path, archive inventory, source tree, license/dependency review |
| WP-02 | Map current database/storage without mutation | 11, 16, 18, 19 | Current data paths, mount evidence, backup/restore gaps, no writes |
| WP-03 | Audit worker execution and durability | 36, 37, 38, 39 | Queue type, persistence, leases, retries, restart behavior, logs |
| WP-04 | Reconcile Render configuration with repository | 41, 42, 49 | Dashboard-vs-config diff, deployment evidence, cost impact |
| WP-05 | Verify wallet/auth boundaries | 21, 22, 27, 28, 31, 32 | Authenticated ownership evidence and read-only test results |
| WP-06 | Review Secrets Manager integration | 31, 33, 34, 35 | Metadata-only audit, permission map, no secret values |
| WP-07 | Establish test and release gates | 46, 47, 50, 100 | Reproducible CI, build/test results, rollback criteria |
| WP-08 | Design agent registry and shared status board | 51, 53, 54, 55, 56, 57 | Versioned role registry, owner/task/state schema, audit events |

## Shared task lifecycle

`PROPOSED → READY → ASSIGNED → IN_PROGRESS → REVIEW → ACCEPTED`

Other terminal/exception states: `BLOCKED`, `REJECTED`, `CANCELLED`.

Every task record should include:
- stable task ID and division/role IDs;
- accountable execution owner (human, Codex subagent, or scheduled automation);
- source branch and isolated worktree;
- scope, explicit exclusions and dependencies;
- acceptance criteria and test commands;
- status timestamps and evidence links;
- risks, rollback and reviewer;
- whether any external action, paid resource, or production permission is required.

## Current repository discovery snapshot (2026-11-28)

- Inspected `main` at `0dc7a0d6737a78db896c176508512bd665440764`; recursive tree contained 990 paths.
- No ZIP/archive file and no AutoSort/organizer-named path was present in that `main` tree snapshot. This does not rule out another repository, branch, ignored/untracked workspace file, or differently named archive.
- `ops/agents/STATUS.md`, `ops/agents/README.md`, `ops/agents/AGENT_CORE.md`, and `ops/agents/AGENT_WALLET.md` were not present at those exact paths on `main`; inspect open PR branches before relying on their documentation.
- `package.json` exposes build, lint, security tests and asset-observation tests. No successful run is implied by the presence of scripts.
- `render.yaml` contains repeated `disk` keys and must be reviewed against the live Render service before any change. Do not edit production configuration as part of this charter.

## Execution status at creation

- Role definitions: 100 proposed.
- Existing scheduled automations: 3 (Lead Integrator, Core Security, Wallet).
- Newly launched independent agents: 0 confirmed by this document.
- AutoSort source located: no.
- Code changes or production changes: none in this charter.
- Merge/deploy authorization: not granted.
