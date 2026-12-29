undefined

## Read-only enrollment format check

Before any upgrade, if you need to determine whether the standalone wallet has a
legacy or historical v2 enrollment, run this independent diagnostic from the
repository root on the original device:

```sh
node termux-usdc/enrollment-status.mjs
```

This does not install or launch `u7`, ask for a PIN, unlock a vault, open a
signer, call any RPC, read credential-file contents, or change files. It reads
only a bounded private enrollment envelope at the original fixed location and
prints format/configuration labels, never the address, endpoint, payload or
other values. A missing/unsafe/unrecognized result is not proof of missing keys.

- `LEGACY_ENCRYPTED_ENVELOPE_UNVERIFIED`: recognizes the older envelope format;
  it does not establish current signer access.
- `SEALED_V2_SOURCE_UNVERIFIED`: recognizes the format from the historical
  December 18 `feature/termux-usdc` implementation. Its source (browser export
  or local signer) is inside the encrypted box and cannot be determined from
  metadata alone. If it was enrolled against a local signer, it requires the
  same original authorized provider. Do not re-enroll, rewrite the envelope,
  guess an endpoint or downgrade host-session restrictions.
- `LOOPBACK_CONFIGURED_UNVERIFIED`: the current environment contains a
  syntactically local signer setting; no service availability, chain or
  account ownership has been checked.

The original `u7-send --status` does not inspect this standalone enrollment;
it checks current environment configuration and may contact its configured
service. This metadata diagnostic deliberately does neither network signing
nor a challenge. Actual provider, account, chain, signer authorization and
funded transfer readiness remain separate checks. It does not enable the
archived transaction adapter.
