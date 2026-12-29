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
watch record ID), as returned by the separate MFA- and account-scoped
GET `/api/assets/contract-preview/targets` endpoint. The established
`/api/assets/registered-wallets` address-only response is unchanged. It is not an arbitrary wallet address or owner ID.

Request body fields (exactly):
- `walletId`: the selected account's existing wallet record ID.
- `chainId`: one of 1, 10, 56, 137, 42161, 8453, 43114 (production EVM networks).
- `contracts`: 1–50 public candidate contract addresses, no symbols or amounts.

For a larger list, deduplicate by chain and lowercase address and submit chunks
of at most 50 sequentially. Each request returns its own chain, block height,
hash, timestamp, finality and coverage. Calls specify that numeric block height;
the same height's hash is re-read before trusting results. This detects an
observed hash change but is not a block-hash-bound EIP-1898 call. Each eth_call
is capped at 500,000 gas. Do not combine chunks into an
atomic snapshot. One scan per account at a time; four concurrent scans per
process and existing server rate limits apply, with 50 preview requests per account per hour. An unavailable RPC, chain ID
mismatch, timeout or inconsistent block cannot be represented as a zero
balance. Unavailable token metadata cannot be silently treated as 18 decimals.

Coverage fields count the unique input candidates separately as positive raw
balance, zero, or unknown. Only a positive raw balance is followed by a
decimals read. The result does not validate token standard, symbol, price,
liquidity, transferability or signing authority. ERC-721 and nonstandard
contracts may expose `balanceOf`; a positive raw word does not establish an
ERC-20 holding. The submitted public wallet and contract queries are sent to the configured
RPC provider or public fallback; that third party may retain them. No personal
archive contents or results are saved or published by this application API. Existing asset synchronization remains unchanged.

On the existing wallet inventory, open **Find token contracts**, select the
existing wallet and network, choose a JSON file containing only a public
contract-address array or a `UNIFIED7_CONTRACT_CANDIDATES_V1` manifest with
`chainId` and `contracts`, then select **Preview live balances**. The browser
reads the file locally, rejects any balance or secret-bearing schema, and
deduplicates up to 2,000 candidates. A manifest's chain selection is fixed;
each candidate's chain membership remains unverified. Only normalized public
contract addresses are sent, in sequential batches. A partial/failed reply or rate limit stops the scan and leaves remaining
candidates unchecked. When a batch has confirmed observations and isolated
unknown entries, a deliberate Continue unchecked contracts action resumes
from the next batch and retains prior counts. Systemic failure and rate limits
never automatically retry.
The panel remains within the existing authenticated wallet view; results
are temporary read-only observations, never imported assets. Closing the
panel stops further requests and discards preview state. A persistent
account-scoped candidate inventory is separate work; do not promote the
preview to spendable assets or reuse historical amounts.
