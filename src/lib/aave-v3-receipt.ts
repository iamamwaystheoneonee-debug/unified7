import { Interface, getAddress, type Provider } from "ethers";

const events = new Interface([
  "event Supply(address indexed reserve,address user,address indexed onBehalfOf,uint256 amount,uint16 indexed referralCode)",
  "event Withdraw(address indexed reserve,address indexed user,address indexed to,uint256 amount)"
]);
const calls = new Interface([
  "function supply(address asset,uint256 amount,address onBehalfOf,uint16 referralCode)",
  "function withdraw(address asset,uint256 amount,address to) returns (uint256)"
]);
const registry = "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e";
const registryInterface = new Interface(["function getPool() view returns (address)"]);

// Verifies a historical receipt only; does not authorize a new transaction.
export async function verifyAaveReceipt(provider: Provider, expected: {
  hash: string; wallet: string; asset: string; amount: bigint; action: "supply" | "withdraw";
}) {
  if (expected.amount <= 0n || !["supply", "withdraw"].includes(expected.action)) throw new Error("Invalid expectation");
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error("Wrong chain");
  const wallet = getAddress(expected.wallet), asset = getAddress(expected.asset);
  const [receipt, tx, finalized] = await Promise.all([
    provider.getTransactionReceipt(expected.hash),
    provider.getTransaction(expected.hash),
    provider.getBlock("finalized")
  ]);
  if (!receipt || !tx || !finalized || receipt.status !== 1 ||
      receipt.blockNumber > finalized.number || tx.blockHash !== receipt.blockHash ||
      tx.chainId !== 1n || tx.value !== 0n || getAddress(tx.from) !== wallet)
    throw new Error("Transaction not finalized or mismatched");
  const block = await provider.getBlock(receipt.blockNumber);
  if (block?.hash !== receipt.blockHash) throw new Error("Noncanonical receipt");
  const raw = await provider.call({ to: registry, data: registryInterface.encodeFunctionData("getPool"), blockTag: receipt.blockNumber });
  const pool = getAddress(registryInterface.decodeFunctionResult("getPool", raw)[0]);
  if (!tx.to || getAddress(tx.to) !== pool) throw new Error("Unexpected pool");
  const data = expected.action === "supply"
    ? calls.encodeFunctionData("supply", [asset, expected.amount, wallet, 0])
    : calls.encodeFunctionData("withdraw", [asset, expected.amount, wallet]);
  if (tx.data.toLowerCase() !== data.toLowerCase()) throw new Error("Unexpected calldata");
  const matches = receipt.logs.filter(log => {
    if (getAddress(log.address) !== pool) return false;
    try {
      const parsed = events.parseLog(log);
      if (!parsed || parsed.name !== (expected.action === "supply" ? "Supply" : "Withdraw")) return false;
      return getAddress(parsed.args[0]) === asset &&
        getAddress(parsed.args[1]) === wallet && getAddress(parsed.args[2]) === wallet &&
        parsed.args[3] === expected.amount;
    } catch { return false; }
  });
  if (matches.length !== 1) throw new Error("Missing or ambiguous settlement event");
  if ((await provider.getBlock(receipt.blockNumber))?.hash !== receipt.blockHash) throw new Error("Chain changed");
  return { hash: receipt.hash, chainId: 1, blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash, pool, wallet, asset, amount: expected.amount.toString(),
    action: expected.action, finalized: true, logIndex: matches[0].index };
}
