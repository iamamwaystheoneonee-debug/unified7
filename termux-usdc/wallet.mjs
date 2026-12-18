import { Contract, getAddress, isHexString, parseUnits, ZeroAddress } from 'ethers'
import { ETHEREUM_USDC, verifyNativeUsdcReceipt } from './native-usdc-receipt.ts'

export function registered(db) {
  if (db.users.length !== 1 || !db.users[0].id) throw Error('Ambiguous owner')
  const wallets = db.wallets.filter(w => w.userId === db.users[0].id && w.assetSymbol === 'ETH')
  const [w] = wallets
  if (wallets.length !== 1 || w.identityLocked !== true || w.blockchainLinked !== true ||
      w.productionMode !== 'live') throw Error('Missing linked wallet')
  const address = getAddress(w.publicAddressEthereum)
  if ([ZeroAddress, ETHEREUM_USDC].includes(address)) throw Error('Invalid address')
  return address
}

export function recipients(records) {
  return records.filter(r => ['ETH','USDC'].includes(r.coinSymbol) && r.id !== 'addr-yield-hub')
    .map(r => ({label:String(r.label).replace(/[^a-zA-Z0-9 ._-]/g,'').slice(0,48), address:getAddress(r.address)}))
}

export function intent(from, recipient, amount) {
  const to = getAddress(recipient)
  if (!isHexString(recipient,20) || [ZeroAddress, ETHEREUM_USDC, getAddress(from)].includes(to) ||
      !/^(0|[1-9]\d{0,70})(\.\d{1,6})?$/.test(amount)) throw Error('Invalid transfer')
  const units = parseUnits(amount,6)
  if (units <= 0n) throw Error('Invalid amount')
  return {from:getAddress(from), to, units}
}

export async function snapshot(provider, from) {
  if ((await provider.getNetwork()).chainId !== 1n) throw Error('Wrong chain')
  const token = new Contract(ETHEREUM_USDC, [
    'function decimals() view returns (uint8)',
    'function balanceOf(address) view returns (uint256)',
    'function transfer(address,uint256) returns (bool)'
  ], provider)
  const blockTag = await provider.getBlockNumber()
  const [code, decimals, eth, usdc, fees] = await Promise.all([
    provider.getCode(ETHEREUM_USDC, blockTag), token.decimals({blockTag}),
    provider.getBalance(from,blockTag), token.balanceOf(from,{blockTag}), provider.getFeeData()
  ])
  if (code === '0x' || decimals !== 6n || !fees.maxFeePerGas || fees.maxPriorityFeePerGas == null)
    throw Error('Unverified token or fees')
  return {token, blockTag, eth, usdc, fees}
}

export async function quote(provider, transfer) {
  const {from,to,units} = transfer
  const {token,eth,usdc,fees} = await snapshot(provider,from)
  if (units > usdc) throw Error('Insufficient USDC')
  if (!await token.transfer.staticCall(to,units,{from})) throw Error('Transfer rejected')
  const gasLimit = ((await token.transfer.estimateGas(to,units,{from})) * 125n + 99n) / 100n
  const {maxFeePerGas,maxPriorityFeePerGas} = fees
  if (gasLimit*maxFeePerGas > eth) throw Error('Insufficient gas balance')
  return {chainId:1, type:2, to:ETHEREUM_USDC, value:0n, gasLimit, maxFeePerGas,
    maxPriorityFeePerGas, data:token.interface.encodeFunctionData('transfer',[to,units]),
    nonce:await provider.getTransactionCount(from,'pending')}
}

export async function status(provider,{hash,from,to,units}) {
  if (!isHexString(hash,32) || (await provider.getNetwork()).chainId !== 1n) throw Error('Invalid lookup')
  const receipt = await provider.getTransactionReceipt(hash)
  if (!receipt) return {state:await provider.getTransaction(hash) ? 'pending' : 'unknown'}
  const confirmations = await receipt.confirmations()
  if (receipt.status === 0) return {state:'reverted',confirmations,receipt}
  try {
    const verified = await verifyNativeUsdcReceipt(provider,hash,from,to,BigInt(units))
    return {state:'finalized',confirmations,receipt:verified}
  } catch {
    return {state:'unverified (check finality and transfer details)',confirmations}
  }
}
