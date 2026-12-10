import assert from "node:assert/strict";
import { type Provider } from "ethers";
import { preflightAave } from "../src/lib/aave-v3-preflight";
import { verifyAaveReceipt } from "../src/lib/aave-v3-receipt";

async function main() {
  const wallet = "0x0000000000000000000000000000000000000001";
  const asset = "0x0000000000000000000000000000000000000002";
  const unavailable = {} as Provider;
  await assert.rejects(preflightAave(unavailable, { wallet, asset, amount: 0n, action: "supply" }), /Invalid Aave input/);
  await assert.rejects(preflightAave(unavailable, { wallet, asset, amount: -1n, action: "withdraw" }), /Invalid Aave input/);
  await assert.rejects(preflightAave(unavailable, { wallet, asset, amount: (1n << 256n) - 1n, action: "withdraw" }), /Invalid Aave input/);
  const wrongChain = { getNetwork: async () => ({ chainId: 11155111n }) } as unknown as Provider;
  await assert.rejects(preflightAave(wrongChain, { wallet, asset, amount: 1n, action: "supply" }), /Unsupported Aave network/);
  const expected = { hash: "0x" + "ab".repeat(32), wallet, asset, amount: 1n, action: "withdraw" as const };
  await assert.rejects(verifyAaveReceipt(wrongChain, expected), /Wrong chain/);
  const missing = {
    getNetwork: async () => ({ chainId: 1n }),
    getTransactionReceipt: async () => null,
    getTransaction: async () => null,
    getBlock: async () => null
  } as unknown as Provider;
  await assert.rejects(verifyAaveReceipt(missing, expected), /not finalized/);
  console.log("Aave fail-closed regression checks passed");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
