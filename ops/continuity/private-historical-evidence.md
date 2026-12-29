# Historical verification register — private wallet view

The existing authenticated wallet tab has an explicitly opened **Historical
verification & audit evidence** panel. It is a display-only view separate from
the existing live ownership, signer, asset and transaction readiness status.

The private register format is JSON with exactly these fields:

```json
{
  "schema": "UNIFIED7_HISTORICAL_VERIFICATION_V1",
  "asOf": "2026-12-29",
  "sections": [
    {
      "title": "Example historical section",
      "entries": [
        {
          "date": "2026-12-27",
          "classification": "RECORDED_STATUS",
          "record": "Historical application registration status (example)",
          "source": "Example historical report"
        }
      ]
    }
  ]
}
```

Allowed classifications: RECORDED_STATUS, HISTORICAL_PROOF_REVALIDATED,
REPORTED_TEST, REPORTED_UNCORROBORATED, HISTORICAL_OBSERVATION, LIMITATION.
Only display fields are accepted, up to 12 sections and 30 entries per
section. Maximum JSON file size is 64 KiB. Never include private keys, raw
signatures, recovery codes, PINs, credentials or transaction instructions.

The owner may open an existing private saved JSON file after signing in on
the original app. The file is read locally in the browser, never uploaded or
persisted, and cleared on closing the panel or a session change. The
locally selected source is expressly labeled.

Optional server persistence: if the exact authenticated account ID is
independently established and the owner has authorized storing the
historical register on the deployment, the existing service's private
configuration can set `U7_PRIVATE_HISTORICAL_EVIDENCE_JSON` to a JSON
object with exactly `ownerUserId` and `register`, where ownerUserId is the
existing immutable account ID and register is the valid document above.
Do not commit the real register to this public repository, bake it into
frontend assets, or infer the account ID from a wallet address, email,
public watch record, or arbitrary administrator. The read endpoint requires
the current canonical authenticated MFA session and exact account binding;
missing and unauthorized registers are indistinguishable. Responses are
private/no-store. This optional binding conveys no signer/owner
authorization and does not modify SOVEREIGN_OWNER_* or any live execution
permissions. With no configuration the local file option remains available.

Historical records do not independently supply balances, reserves, present
private-key access, signing or transaction permissions. No account, ledger,
wallet, provider, or transaction state is changed by viewing this register.
