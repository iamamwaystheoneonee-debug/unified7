# UNIFIED7 USDC for Termux

Use the existing registered Ethereum signer. This client sends native USDC on Ethereum mainnet only. It requires ETH for gas.

## Install once

Install the matching Termux:API Android app and allow Termux to access Downloads if using shared storage. Use Node 24 or newer with npm, `termux-keystore`, `flock` and `stty`.

1. In the updated UNIFIED7 browser Vault Security panel, unlock the existing wallet and choose **Export encrypted vault and public recipients for Termux**. Keep the encrypted export private.
2. From the repository root in an interactive Termux shell, run

   ```sh
   bash termux-usdc/install.sh
   ```

3. Check the displayed address against your independent registration records. The app reads the linked ETH wallet from local recovery snapshots or asks for an existing registration database path. A recorded address alone does not establish control.
4. The app looks for `~/storage/downloads/u7-vault.json` or prompts for its path. Enter the original vault passphrase locally once. Setup requires a matching cryptographic signer proof. Create and confirm an 8–32 digit PIN. The app binds local unlock to Android Keystore. Hardware backing depends on the device.

If enrollment was interrupted, run `u7` to resume. Keep the original browser vault and an encrypted backup in a safe location. Remove the shared Downloads copy after successful enrollment.

## Send and verify

Run `u7`, enter your PIN, choose a saved address or enter one, then enter the USDC amount with up to six decimal places. Check the entire destination, amount and maximum gas charge. Confirm Coinbase deposit addresses independently for Ethereum mainnet. Saved labels alone cannot verify the recipient.

Press **S** at the Send prompt only when ready to broadcast. Any other key cancels. Approval expires after 60 seconds. Keep Termux running while the client checks confirmations, the matching USDC transfer event and Ethereum finality.

- `u7 balance` reads public balances without unlocking.
- `u7 history` displays local audit records after unlock.
- `u7 circle` reads Circle balances if the vault contains `circleApiKey` and `circleWalletId`.

## Recovery

Five failed PIN attempts trigger a 15-minute local lockout. Preserve `~/.unified7/usdc`, including the private local audit history. Losing the Android Keystore key can prevent PIN recovery. Retain the original encrypted export and passphrase separately.

If interrupted after approval, run `u7` to resume tracking the saved hash. Check the Etherscan link before taking further action. Unknown or unverified status can persist. Never resend solely because a receipt is missing.
