# UNIFIED7 USDC for Termux

Use the existing registered Ethereum signer. This client sends native USDC and ETH on Ethereum mainnet. It requires ETH for gas.

## Install once

Install the matching Termux:API Android app and allow Termux to access Downloads if using shared storage. Use Node 24 or newer with npm, `termux-keystore`, `flock` and `stty`.

1. Open https://sovereigns.ca/u7 in the same browser and profile used to save the vault. Check the site and select the registered address. If the original site was a different origin, use its encrypted keystore export instead. Keep the encrypted export private.
2. From the repository root in an interactive Termux shell, run

   ```sh
   bash termux-usdc/install.sh
   ```

3. Check the displayed address against your independent registration records. The app reads the linked ETH wallet from local recovery snapshots or asks for an existing registration database path. A recorded address alone does not establish control.
4. The app checks Termux private storage and Android Downloads for matching encrypted exports. It prompts for the file path if the choice is missing or ambiguous. Enter the original vault passphrase locally once. Setup requires a matching cryptographic signer proof. Create and confirm an 8–32 digit PIN. The app binds local unlock to Android Keystore. Hardware backing depends on the device.

If enrollment was interrupted, run `u7` to resume. Keep the original browser vault and an encrypted backup in a safe location. Remove the shared Downloads copy after successful enrollment.

## Send and verify

Run `u7`, enter your PIN, select USDC or ETH, choose a saved address or enter one, then enter the amount (six decimals for USDC, eighteen for ETH). Check the entire destination, amount and maximum gas charge. Confirm Coinbase deposit addresses independently for Ethereum mainnet. Saved labels alone cannot verify the recipient.

Press **S** at the Send prompt only when ready to broadcast. Any other key cancels. Approval expires after 60 seconds. Keep Termux running while the client checks confirmations, the matching transfer details and Ethereum finality.

- `u7 balance` reads public balances without unlocking.
- `u7 history` displays local audit records after unlock.
- `u7 circle` reads Circle balances if the vault contains `circleApiKey` and `circleWalletId`.

## Recovery

Five failed PIN attempts trigger a 15-minute local lockout. Preserve `~/.unified7/usdc`, including the private local audit history. Losing the Android Keystore key can prevent PIN recovery. Retain the original encrypted export and passphrase separately.

If interrupted after approval, run `u7` to resume tracking the saved hash. Check the Etherscan link before taking further action. Unknown or unverified status can persist. Never resend solely because a receipt is missing.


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
