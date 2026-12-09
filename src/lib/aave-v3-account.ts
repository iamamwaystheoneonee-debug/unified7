import { Contract, getAddress, ZeroAddress, type Provider } from "ethers";
import { AAVE_ETHEREUM_POOL } from "./aave-v3-transactions";

const registry = "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e";
const registryAbi = [
  "function getPool() view returns (address)",
  "function getPoolDataProvider() view returns (address)",
];
const dataProviderAbi = [
  "function getAllReservesTokens() view returns (tuple(string symbol,address tokenAddress)[])",
  "function getUserReserveData(address,address) view returns (uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint40,bool)",
];
const tokenAbi = ["function decimals() view returns (uint8)"];
const poolAbi = ["function getUserAccountData(address) view returns (uint256,uint256,uint256,uint256,uint256,uint256)"];

export async function resolveAaveMarket(provider: Provider, blockTag: number | "latest" = "latest") {
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error("Switch your wallet to Ethereum Mainnet.");
  const registryContract = new Contract(registry, registryAbi, provider);
  const [registryCode, poolAddress, dataAddress] = await Promise.all([
    provider.getCode(registry, blockTag),
    registryContract.getPool({ blockTag }),
    registryContract.getPoolDataProvider({ blockTag }),
  ]);
  const pool = getAddress(poolAddress);
  const dataProvider = getAddress(dataAddress);
  if (registryCode === "0x" || pool !== AAVE_ETHEREUM_POOL || dataProvider === ZeroAddress) {
    throw new Error("Aave Ethereum Core registry could not be verified.");
  }
  const codes = await Promise.all([provider.getCode(pool, blockTag), provider.getCode(dataProvider, blockTag)]);
  if (codes.includes("0x")) throw new Error("Aave contract code is missing.");
  return { pool, dataProvider: new Contract(dataProvider, dataProviderAbi, provider) };
}

export async function readAaveAccount(provider: Provider, wallet: string) {
  const address = getAddress(wallet);
  if (address === ZeroAddress) throw new Error("Invalid wallet");
  const block = await provider.getBlock("latest");
  if (!block || !block.hash) throw new Error("Missing block");
  const blockTag = block.number;
  const { pool, dataProvider } = await resolveAaveMarket(provider, blockTag);
  const [data, reserves] = await Promise.all([
    new Contract(pool, poolAbi, provider).getUserAccountData(address, { blockTag }),
    dataProvider.getAllReservesTokens({ blockTag }) as Promise<{ symbol: string; tokenAddress: string }[]>,
  ]);
  const positions: { asset: string; symbol: string; decimals: number; supplied: bigint; debt: bigint; collateral: boolean }[] = [];
  for (let offset = 0; offset < reserves.length; offset += 8) {
    const batch = await Promise.all(reserves.slice(offset, offset + 8).map(async ({ tokenAddress: asset, symbol }) => {
      const [supplied, stableDebt, variableDebt, , , , , , collateral] =
        await dataProvider.getUserReserveData(asset, address, { blockTag });
      const debt = stableDebt + variableDebt;
      if (supplied === 0n && debt === 0n) return null;
      const decimals = Number(await new Contract(asset, tokenAbi, provider).decimals({ blockTag }));
      return { asset, symbol, decimals, supplied, debt, collateral };
    }));
    positions.push(...batch.filter(position => position !== null));
  }
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error("Block changed");
  return { chainId: 1, address, pool, blockNumber: blockTag, blockHash: block.hash,
    observedAt: new Date().toISOString(), ownershipVerified: false,
    positions, reserves: reserves.map(({ symbol, tokenAddress }) => ({ symbol, asset: tokenAddress })),
    collateralBase: data[0].toString(), debtBase: data[1].toString(),
    availableBorrowsBase: data[2].toString(), liquidationThresholdBps: data[3].toString(),
    ltvBps: data[4].toString(), healthFactorWad: data[5].toString() };
}
