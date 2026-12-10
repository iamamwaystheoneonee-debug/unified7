import { Contract, Interface, getAddress, ZeroAddress, type Provider } from "ethers";
import { readAaveAccount } from "./aave-v3-account";

const poolInterface = new Interface([
  "function supply(address asset,uint256 amount,address onBehalfOf,uint16 referralCode)",
  "function withdraw(address asset,uint256 amount,address to) returns (uint256)"
]);
const tokenAbi = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)"
];

// Read-only simulation. Never grants allowances, signs, or broadcasts.
export async function preflightAave(
  provider: Provider,
  input: { wallet: string; asset: string; amount: bigint; action: "supply" | "withdraw" }
) {
  const wallet = getAddress(input.wallet);
  const asset = getAddress(input.asset);
  if (wallet === ZeroAddress || asset === ZeroAddress || input.amount <= 0n ||
      input.amount >= (1n << 256n) - 1n) throw new Error("Invalid Aave input");
  if (input.action !== "supply" && input.action !== "withdraw") throw new Error("Invalid action");
  const account = await readAaveAccount(provider, wallet);
  if (await provider.getCode(asset, account.blockNumber) === "0x") throw new Error("Missing asset contract");
  const token = new Contract(asset, tokenAbi, provider);
  if (input.action === "supply") {
    const [balance, allowance] = await Promise.all([
      token.balanceOf(wallet, { blockTag: account.blockNumber }),
      token.allowance(wallet, account.pool, { blockTag: account.blockNumber })
    ]);
    if (balance < input.amount) throw new Error("Insufficient token balance");
    if (allowance < input.amount) throw new Error("Separate wallet-approved allowance required");
  }
  const data = input.action === "supply"
    ? poolInterface.encodeFunctionData("supply", [asset, input.amount, wallet, 0])
    : poolInterface.encodeFunctionData("withdraw", [asset, input.amount, wallet]);
  const request = { from: wallet, to: account.pool, data, value: 0n, chainId: 1 };
  const result = await provider.call({ ...request, blockTag: account.blockNumber });
  if (input.action === "withdraw" &&
      poolInterface.decodeFunctionResult("withdraw", result)[0] !== input.amount) {
    throw new Error("Unexpected simulated withdrawal amount");
  }
  const gas = await provider.estimateGas(request);
  if ((await provider.getBlock(account.blockNumber))?.hash !== account.blockHash ||
      (await provider.getNetwork()).chainId !== 1n) throw new Error("Chain observation changed");
  return { account, action: input.action, asset, amount: input.amount.toString(),
    estimatedGas: gas.toString(), simulated: true, ownershipVerified: false,
    broadcast: false };
}
