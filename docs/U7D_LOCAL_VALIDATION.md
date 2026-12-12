# U7D local validation boundary

The U7D reserve-token source and deterministic compiler in this branch are a
local-development milestone only. Compilation produces no deployment artifact
file and does not access RPC endpoints, issuer credentials, signing keys, or
wallets. No contract was deployed and no settlement was submitted.

`npm run test:u7d-reserve-observation` uses a mocked provider. It verifies
finalized-block pinning and runtime metadata while deliberately leaving reserve
eligibility and coverage unset. A live reserve observation requires an operator
to supply a read-only Ethereum RPC endpoint and explicit deployment metadata;
it still cannot establish custody ownership, segregation, or encumbrances.

The issuer must be independently authorized and its funding provenance
reconciled before any future issuance. Contract compilation and passing local
tests do not authorize deployment, issuance, redemption, or production use.
