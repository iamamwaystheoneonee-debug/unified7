# UNIFIED7 USDC for Termux

Use the existing registered Ethereum signer. This client sends native USDC and ETH on Ethereum mainnet. It requires ETH for gas.

## Install once

Install the matching Termux:API Android app and allow Termux to access Downloads if using shared storage. Use Node 24 or newer with npm, `termux-keystore`, `flock` and `stty`.

1. If your existing local signer is already configured through `U7_SIGNER_RPC`, skip browser export. Otherwise open https://sovereigns.ca/u7 in the same browser and profile used to save the vault. Check the site and select the registered address. If the original site was a different origin, use its encrypted keystore export instead. Keep the encrypted export private.
2. From the repository root in an interactive Termux shell, run

   ```sh
   bash termux-usdc/install.sh
   ```

3. Check the displayed address against your independent registration records. The app reads the linked ETH wallet from local recovery snapshots or asks for an existing registration database path. A recorded address alone does not establish control.
4. For browser signing, the app checks Termux private storage and Android Downloads for matching encrypted exports. It prompts for the file path if the choice is missing or ambiguous. Enter the original vault passphrase locally once. Setup requires a matching cryptographic signer proof. Create and confirm an 8–32 digit PIN. The app binds local unlock to Android Keystore. Hardware backing depends on the device.

If enrollment was interrupted, run `u7` to resume. Keep the original browser vault and an encrypted backup in a safe location. Remove the shared Downloads copy after successful enrollment.

## Existing Termux signer

For a new PIN enrollment, the original `u7-send` setting `U7_SIGNER_RPC` takes precedence. Use the existing loopback service on 127.0.0.1. The endpoint is sealed under the PIN and Android Keystore. It must stay available at the same location. Later launches use the sealed endpoint even when the environment setting is absent. Existing browser enrollments remain bound to their original signer.

The service must support `eth_accounts`, Ethereum mainnet `eth_chainId`, EIP-191 `personal_sign` and sign-only `eth_signTransaction`. The client checks the recovered address at unlock and verifies every signed transaction before submission. A configured hosted `U7_SESSION_FILE` requires an additional account inventory check and blocks this local-only adapter. The adapter never sends that credential off-device.

## Send and verify

Run `u7`, enter your PIN, select USDC or ETH, choose a saved address or enter one, then enter the amount (six decimals for USDC, eighteen for ETH). Check the entire destination, amount and maximum gas charge. Confirm Coinbase deposit addresses independently for Ethereum mainnet. Saved labels alone cannot verify the recipient.

Press **S** at the Send prompt only when ready to broadcast. Any other key cancels. Approval expires after 60 seconds. Keep Termux running while the client checks confirmations, the matching transfer details and Ethereum finality.

- `u7 balance` reads public balances without unlocking.
- `u7 history` displays local audit records after unlock.
- `u7 circle` reads Circle balances if the vault contains `circleApiKey` and `circleWalletId`.

## Recovery

Five failed PIN attempts trigger a 15-minute local lockout. Preserve `~/.unified7/usdc`, including the private local audit history. Losing the Android Keystore key can prevent PIN recovery. Retain the original encrypted export and passphrase separately.

If interrupted after approval, run `u7` to resume tracking the saved hash. Check the Etherscan link before taking further action. Unknown or unverified status can persist. Never resend solely because a receipt is missing.
