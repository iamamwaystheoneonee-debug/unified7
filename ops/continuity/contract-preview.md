# Account-scoped contract discovery preview

This read-only API supplements configured and indexed EVM discovery when those
sources do not cover a historical public contract list. It does not import an
archive, update a wallet, add to balances, approve tokens, sign, broadcast,
establish token identity, or assert ownership/spendability. No candidate list is
stored in Git or the server environment. This preview is not a complete
blockchain index.

Use POST `/api/assets/contract-preview` in the existing MFA-authenticated wallet
session. Supply the existing account scope using the same
`X-U7-Expected-Account` header as the public watch registration path. The wallet
ID must be an existing exact account wallet record ID (or explicit read-only
watch record ID), as identified by `walletRecordId` in the unified asset
observations. It is not an arbitrary wallet address or owner ID.

Request body fields (exactly):
- `walletId`: the selected account's existing wallet record ID.
- `chainId`: one of 1, 10, 56, 137, 42161, 8453, 43114 (production EVM networks).
- `contracts`: 1–50 public candidate contract addresses, no symbols or amounts.

For a larger list, deduplicate by chain and lowercase address and submit chunks
of at most 50 sequentially. Each request returns its own chain, block height,
hash, timestamp, finality and coverage; do not combine chunks into an
atomic snapshot. One scan per account at a time; four concurrent scans per
process and existing server rate limits apply, with 50 preview requests per account per hour. An unavailable RPC, chain ID
mismatch, timeout or inconsistent block cannot be represented as a zero
balance. Unavailable token metadata cannot be silently treated as 18 decimals.

Coverage fields count the unique input candidates separately as positive raw
balance, zero, or unknown. Only a positive raw balance is followed by a
decimals read. The result does not validate token standard, symbol, price,
liquidity, transferability or signing authority. ERC-721 and nonstandard
contracts may expose `balanceOf`; a positive raw word does not establish an
ERC-20 holding. No personal archive contents or results are logged, saved or
published by this API. Existing asset synchronization remains unchanged.

This branch provides the bounded authenticated preview API and its tests.
A deliberate mobile selection/import UI and persistent account-scoped
candidate inventory, if later required, are separate work; do not promote the
preview into spendable assets or reuse historical amounts.
