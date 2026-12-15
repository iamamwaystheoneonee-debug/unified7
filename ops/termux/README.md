# u7-send

From the extracted directory in Termux, run `bash install.sh` once. This installs a separate launcher alongside u7. Use Node 22 or newer. Run `u7-send` in a private terminal.

The launcher expects U7_SIGNER_RPC to point to your existing trusted loopback JSON-RPC signer on 127.0.0.1. It must expose eth_accounts and eth_signTransaction for Ethereum type 2 transactions and enforce your wallet's authorization policy. Only use an access-controlled service. Never expose an unlocked RPC port. Browser wallets and the hosted u7 status script do not provide this interface. No key import or generation is performed. Account selection uses the signer's account list. With U7_SESSION_FILE configured, only addresses also observed in the authenticated Ethereum inventory are eligible. Inventory alone never proves signer authority. The server checks its own wallet registry separately during optional sync.

EVM_RPC_URL_1 and EVM_RPC_URL_43114 override the repository's public Ethereum and Avalanche RPC defaults. Public RPC services see queried addresses and transaction data. U7_RECIPIENTS_FILE can point to a private JSON array of public EVM address strings. Use only recipients known to accept the asset on Ethereum mainnet. Contract execution can have side effects. Spendable amounts are estimates based on RPC pending state and the gas cap.

Only Ethereum ETH, USDC, USDT and DAI transfers are enabled. Avalanche is read-only. Check the full addresses, amount, network, contract and fee before typing SEND. A signed hash alone does not prove submission. If interrupted, use `u7-send --history` then `u7-send --resume HASH`. Resume only queries status and retries optional sync. Missing pending data can mean the provider has limited visibility or the transaction was dropped or replaced. Never resend on timeout alone. Monitoring requires a provider supporting finalized blocks. Local history in ~/.u7-send/history.jsonl contains public transaction details in plaintext.

Optional sync uses U7_SESSION_FILE pointing to a protected file containing an existing Sovereigns.ca bearer token. Only set this after deploying the receipt API and applying migrations/20261215_eth_receipts.sql to the configured PostgreSQL database. The server receives the transaction hash, independently checks successful finalized Ethereum execution and sender registration, and stores an account-scoped observation. Avery can read the latest observed block aloud on demand. This does not post a ledger credit or a Circle settlement.

## Inventory commands

Run `u7-send --status` for hosted readiness and configured signer/session checks. Use `u7-send --assets` to read all observations returned by the authenticated UNIFIED7 API. Use `u7-send --circle` for the owner-bound Circle production wallet endpoint. Both require U7_SESSION_FILE. Circle credentials stay on the server. The endpoint currently reads one configured wallet. A Circle token balance alone does not establish availability.

Use `u7-send --import FILE.json` to view a local export without uploading or modifying it. Supply a JSON array or an object containing observations. Each record needs symbol. Optional fields include network, numeric chainId, address, contractAddress, amount as a decimal string, observedAt, numeric priceUsd and priceObservedAt. Imported records stay separate from signing and do not persist in the ledger. Use a public asset export only. Never supply a vault or secret backup.

Columns show source, network, chain ID, symbol, amount, account, contract, timestamp and valuation or availability details. Market values are approximate. Cached and offline prices may be stale. Native USDC contract labels use chain ID and contract address for Ethereum, Avalanche, Arbitrum, Base, Optimism and Polygon per https://developers.circle.com/stablecoins/usdc-contract-addresses . Other records retain source labels. No account totals are inferred from overlapping observations.

## Local reads and integration access

Run `u7-send --local --assets` or `u7-send --local --circle` with U7_LOCAL_SESSION_FILE pointing to a protected session file for your local UNIFIED7 server. Only use this option when your own trusted process controls 127.0.0.1 port 3000. These read requests use loopback HTTP and reject redirects. Hosted sessions are never used as a fallback.

Run `u7-send --local --wallets` with U7_LOCAL_INTEGRATION_KEY_FILE for the local registry. The hosted equivalent is `u7-send --wallets` with U7_INTEGRATION_KEY_FILE. Each expects an integration bearer key scoped to wallets:read for that server. Use private files in Termux home with mode 600. The registry response lists ledger amounts and registered Ethereum, Bitcoin and Solana addresses. Trust Mesh connection proofs do not authorize blockchain signing. Local mode cannot sign or submit.

Run `u7-send --watch PUBLIC_EVM_ADDRESS` for a read-only Ethereum and Avalanche pending balance lookup. This shares the public address with the configured RPC providers. Coverage is limited to the configured native currencies and token contracts. No session or signer is used.

## Wallet browser

Use `u7 wallet` or `u7-send --wallet` for an Ethereum form served on this device for 30 minutes. With no configured signer, `u7 send` opens this form too. Open the private link inside a wallet browser supporting window.ethereum. Keep Termux and the page running. The wallet handles approval and pays ETH gas. No server account or voice login signs a transaction. Keep the hash in wallet history and check it with `u7 tx ethereum HASH` if interrupted. Never retry solely because the page closed. Wallet browser transfers are recorded by the wallet separately from CLI history.
