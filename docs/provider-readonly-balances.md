# Read only provider balances

The authenticated Wallet and Earn inventory can show exchange or wallet balances from Coinbase, Kraken, Circle Programmable Wallets, Wise, and configured EVM RPC sources. Each provider observation retains its source and account reference. Provider balances are not added to internal-ledger or on-chain valuation totals.

## Owner binding and credentials

Bind a provider account to one authenticated application user with that provider's `*_OWNER_USER_ID` or `*_OWNER_EMAIL` setting. `SOVEREIGN_OWNER_USER_ID` and `SOVEREIGN_OWNER_EMAIL` are accepted as the shared owner binding. Credentials can be stored in the existing Secret Manager or environment configuration; secret values are never returned by the APIs.

Coinbase uses `COINBASE_READONLY_API_KEY_ID` and `COINBASE_READONLY_API_SECRET_RAW`, with the existing `COINBASE_API_KEY_ID` / `COINBASE_API_SECRET_RAW` and `CDP_API_KEY_NAME` / `CDP_API_KEY_PRIVATE_KEY` aliases accepted. The server requires a CDP EC key, checks the key permission endpoint for `can_view=true`, `can_trade=false`, and `can_transfer=false`, then reads all account pages. A permission mismatch or incomplete page sequence suppresses all Coinbase balances.

Kraken prefers `KRAKEN_READONLY_API_KEY` and `KRAKEN_READONLY_API_SECRET`. Existing `KRAKEN_API_KEY` / `KRAKEN_API_SECRET` aliases are used only after the API reports exactly the `query-funds` permission. The adapter reads Kraken's extended-balance endpoint and reports total, held, credit and available amounts using Kraken's documented formula `balance + credit - credit_used - hold_trade`. Duplicate aliases that normalize to the same asset fail closed.

Circle reads only a production Programmable Wallet configured with `CIRCLE_PRODUCTION_API_KEY` and `CIRCLE_PRODUCTION_WALLET_ID`. The `Circle_sandbox_key` configuration is explicitly ignored. The returned chain must be recognized as a supported mainnet before a balance is shown.

Alchemy token discovery is part of the existing EVM watch scanner. A configured endpoint must support `alchemy_getTokenBalances`; otherwise, configured token contracts and native assets can still be scanned and the indexed-discovery status reports unavailable. EVM observations remain public-address reads and do not prove ownership or signing authority.

## Read endpoints

- `GET /api/coinbase/balances`
- `GET /api/kraken/balances`
- `GET /api/circle/balances`
- `GET /api/assets/unified`

The first three return only fresh provider responses and never substitute ledger data or a cached balance. The unified endpoint overlays fresh provider reads even when its on-chain snapshot comes from encrypted cache. Every portfolio observation is labelled provider reported and spendability remains `NOT_ASSERTED`.

No endpoint in this read-only integration places orders, transfers, withdrawals, or settlements.

## Live and blocked route boundaries

`GET /api/gateways/health` reports local credential presence as `configured` or `unconfigured`; it does not authenticate to these providers. `connected` is reserved for an actually checked connection. `unverified` means the gateway is listed but this health check does not probe it.

| Provider/route | Boundary |
| --- | --- |
| Stripe | PaymentIntent creation can call Stripe when configured. `POST /api/stripe/payout` is fail-closed pending verified bank settlement; the client must not invent a payout receipt or ledger entry from an error response. |
| Plaid | Link-token, link, token-exchange, Stripe Connect, and Plaid ACH execution routes are fail-closed. Configured credentials do not mean a linked bank account. |
| Coinbase / Kraken | The balance adapters are read-only and permission-checked. Trade and send endpoints are gated; health status is not a balance or authenticated connection check. |
| Circle | Production wallet balances and authenticated settlement evidence can be read. Sandbox keys are ignored by the production balance route; no send is initiated by diagnostics. |
| Wise | Owner-bound live provider operations exist, including an outbound transfer path. Health reporting makes no Wise request; its status does not authorize or claim a transfer. |
| Bank / settlement | Generated wire/interbank instructions are marked `GENERATED_NOT_SUBMITTED`; external settlement is not verified. Bank payout and account-link routes remain gated until authenticated provider evidence is available. |

The local gateway-health regression tests inject their status-feed dependency and use fixture environment values. They do not call financial providers or move funds.
