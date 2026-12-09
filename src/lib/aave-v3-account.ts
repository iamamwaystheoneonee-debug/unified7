import { Contract, getAddress, ZeroAddress, type Provider } from "ethers";

const registry = "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e";
const registryAbi = ["function getPool() view returns (address)"];
const poolAbi = ["function getUserAccountData(address) view returns (uint256,uint256,uint256,uint256,uint256,uint256)"];

// Ethereum Core market only. Public observation, not proof of wallet control.
export async function readAaveAccount(provider: Provider, wallet: string) {
  const address = getAddress(wallet);
  if (address === ZeroAddress) throw new Error("Invalid wallet");
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error("Unsupported Aave network");
  const block = await provider.getBlock("latest");
  if (!block || !block.hash) throw new Error("Missing block");
  const blockTag = block.number;
  if (await provider.getCode(registry, blockTag) === "0x") throw new Error("Missing Aave registry");
  const pool = getAddress(await new Contract(registry, registryAbi, provider).getPool({ blockTag }));
  if (pool === ZeroAddress || await provider.getCode(pool, blockTag) === "0x") throw new Error("Missing Aave pool");
  const data = await new Contract(pool, poolAbi, provider).getUserAccountData(address, { blockTag });
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error("Block changed");
  return { chainId: 1, address, pool, blockNumber: blockTag, blockHash: block.hash,
    observedAt: new Date().toISOString(), ownershipVerified: false,
    collateralBase: data[0].toString(), debtBase: data[1].toString(),
    availableBorrowsBase: data[2].toString(), liquidationThresholdBps: data[3].toString(),
    ltvBps: data[4].toString(), healthFactorWad: data[5].toString() };
}
