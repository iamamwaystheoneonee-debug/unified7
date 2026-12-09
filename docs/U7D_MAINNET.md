# U7D on Ethereum Mainnet

`U7DReserveToken` is a new deployment candidate. Its supply starts at zero, and it uses six decimal places to match native Circle USDC. Existing U7D balances and contracts require a separate, verified migration decision.

## Release

1. Approve a production issuer contract under the existing signing authority. Record its Ethereum address and reviewed runtime code hash. For a proxy or multisig, independently verify the implementation, owners, threshold, and enabled modules. Runtime code at the proxy address alone cannot establish those properties.
2. Compile with `npm run u7d:compile`. Set `ETHEREUM_RPC_URL`, `U7D_ISSUER_ADDRESS`, and `U7D_ISSUER_RUNTIME_HASH`, then run `npm run u7d:prepare-deployment`. This reads finalized Ethereum state and produces unsigned creation calldata and the expected deployed runtime hash.
3. After required checks and release approval, submit the creation transaction through the existing authorized wallet. Record its finalized receipt and verify chain ID, contract address, exact expected runtime code hash, issuer, native USDC address, decimals, and zero supply. Publish the verified source and canonical deployment record before enabling it in the app.
4. Configure the deployed token as both `U7D_CONTRACT_ADDRESS` and `U7D_RESERVE_ADDRESS` and set `U7D_RUNTIME_CODE_HASH` to its verified runtime hash. Run `npm run u7d:observe-reserves`. Record observed balances and eligibility evidence independently.

## Operation

Use `npm run u7d:verify-settlement -- issue|redeem TX_HASH HOLDER RAW_AMOUNT REFERENCE` with the expected values recorded for the request. The command checks the finalized receipt, the configured token runtime and the matching U7D and USDC events.

- Reconcile each cleared Circle settlement or equivalent approved funding source to the issuer's native USDC on Ethereum. Retain custody and source records proving the allocation is owned outright and free of liens, collateral obligations, or borrowing. Circle account balances and transfers to the issuer remain outside the segregated vault balance.
- The issuer uses the exact USDC allowance for the reserve contract and calls `issue` with a unique, opaque reference for the approved allocation. The call pulls that exact amount of USDC into the vault and mints the same number of U7D units atomically. After finality, match the USDC transfer and U7D issuance events to the approved reference.
- Holders call `redeem` with a unique reference, reusing that reference for the same request if a transaction is retried. The contract burns the caller's U7D and transfers an equal amount of native USDC to the caller atomically. Confirm both the U7D burn and USDC transfer against the finalized receipt.
- Reserve custody is inside the token contract. It has no withdrawal by an administrator, lending path or upgrade hook. Transfers sent directly to the vault do not mint U7D. `reserveStatus` and the operator diagnostic report raw on-chain balances. The issuer remains responsible for funding eligibility records.
