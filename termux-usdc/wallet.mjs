import { Contract, MaxUint256, getAddress, isHexString, parseUnits, ZeroAddress } from 'ethers'
import { ETHEREUM_USDC, verifyNativeUsdcReceipt } from './native-usdc-receipt.ts'

// Registration identifies an address only. Setup and unlock must independently
// authenticate the matching encrypted vault and verify signer authority.
export function registered(db) {
  if (!db || !Array.isArray(db.users) || db.users.length !== 1 ||
      typeof db.users[0]?.id !== 'string' || !db.users[0].id.trim() ||
      !Array.isArray(db.wallets)) throw Error('Ambiguous owner')
  const owner = db.users[0]
  const owned = db.wallets.filter(w => w && w.userId === owner.id)
  const wallets = owned.filter(w => w.assetSymbol === 'ETH' ||
      (w.type === 'EVM' && !Object.hasOwn(w, 'assetSymbol')))
  if (wallets.length !== 1) throw Error('Missing or ambiguous linked wallet')
  const [w] = wallets
  let address
  if (w.assetSymbol === 'ETH') {
    // Preserve the modern registration requirements; never downgrade a
    // modern record with missing or disabled authorization flags.
    if (w.identityLocked !== true || w.blockchainLinked !== true ||
        w.productionMode !== 'live') throw Error('Missing linked wallet')
    address = getAddress(w.publicAddressEthereum)
  } else {
    // Historical registration archives have a distinct schema. Their
    // recorded status is not a current signing credential or proof of funds.
    if (owner.status !== 'ACTIVE_VERIFIED' || w.type !== 'EVM' ||
        w.status !== 'SPENDABLE_ACTIVE' || !isHexString(w.address, 20) ||
        ['identityLocked','blockchainLinked','productionMode','publicAddressEthereum']
          .some(field => Object.hasOwn(w, field))) throw Error('Invalid historical registration')
    address = getAddress(w.address)
  }
  if ([ZeroAddress, ETHEREUM_USDC].includes(address)) throw Error('Invalid address')
  return address
}

export function recipients(records) {
  return records.filter(r => ['ETH','USDC'].includes(r.coinSymbol) && r.id !== 'addr-yield-hub')
    .map(r => ({label:String(r.label).replace(/[^a-zA-Z0-9 ._-]/g,'').slice(0,48), address:getAddress(r.address)}))
}

export function intent(from, recipient, amount, asset='USDC') {
  if (!['USDC','ETH'].includes(asset)) throw Error('Unsupported asset')
  const decimals = asset === 'ETH' ? 18 : 6
  const to = getAddress(recipient)
  if (!isHexString(recipient,20) || [ZeroAddress, ETHEREUM_USDC, getAddress(from)].includes(to) ||
      !/^(0|[1-9]\d{0,70})(\.\d{1,18})?$/.test(amount) || (amount.split(".")[1]?.length ?? 0) > decimals) throw Error('Invalid transfer')
  const units = parseUnits(amount,decimals)
  if (units <= 0n || units > MaxUint256) throw Error('Invalid amount')
  return {from:getAddress(from), to, units, asset}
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

export function checkGas(estimate,fees,eth,value) {
  const {maxFeePerGas,maxPriorityFeePerGas} = fees
  if (estimate < 21000n || maxFeePerGas <= 0n || maxPriorityFeePerGas < 0n ||
      maxPriorityFeePerGas > maxFeePerGas) throw Error('Invalid gas estimate')
  const gasLimit = (estimate*125n + 99n)/100n
  if (value + gasLimit*maxFeePerGas > eth) throw Error('Insufficient ETH for amount and gas')
  return {gasLimit,maxFeePerGas,maxPriorityFeePerGas}
}

export async function quote(provider, transfer) {
  const {from,to,units,asset='USDC'} = transfer
  const {token,eth,usdc,fees} = await snapshot(provider,from)
  let request
  if (asset === 'ETH') {
    request = {to,value:units,data:'0x'}
  } else if (asset === 'USDC') {
    if (units > usdc) throw Error('Insufficient USDC')
    if (!await token.transfer.staticCall(to,units,{from})) throw Error('Transfer rejected')
    request = {to:ETHEREUM_USDC,value:0n,data:token.interface.encodeFunctionData('transfer',[to,units])}
  } else throw Error('Unsupported asset')
  const estimate = await provider.estimateGas({from,...request})
  return {chainId:1,type:2,...request,...checkGas(estimate,fees,eth,request.value),
    nonce:await provider.getTransactionCount(from,'pending')}
}

async function verifyEth(provider,receipt,confirmations,hash,from,to,amount) {
  const [tx,canonical,finalized] = await Promise.all([
    provider.getTransaction(hash),provider.getBlock(receipt.blockNumber),provider.getBlock('finalized')
  ])
  if (amount <= 0n || !tx || tx.chainId !== 1n || tx.hash !== hash ||
      tx.value !== amount || tx.data !== '0x' || tx.from !== from || tx.to !== to ||
      receipt.hash !== hash || receipt.status !== 1 || receipt.from !== from || receipt.to !== to ||
      tx.blockNumber !== receipt.blockNumber || tx.blockHash !== receipt.blockHash ||
      !canonical?.hash || canonical.hash !== receipt.blockHash || confirmations < 2 ||
      !finalized || finalized.number < receipt.blockNumber) throw Error('ETH transfer unverified')
  return receipt
}

export async function status(provider,{hash,from,to,units,asset='USDC'}) {
  if (!['ETH','USDC'].includes(asset)) throw Error('Unsupported asset')
  if (!isHexString(hash,32) || (await provider.getNetwork()).chainId !== 1n) throw Error('Invalid lookup')
  const receipt = await provider.getTransactionReceipt(hash)
  if (!receipt) return {state:await provider.getTransaction(hash) ? 'pending' : 'unknown'}
  const confirmations = await receipt.confirmations()
  if (receipt.status === 0) return {state:'reverted',confirmations,receipt}
  try {
    const verified = asset === 'ETH'
      ? await verifyEth(provider,receipt,confirmations,hash,from,to,BigInt(units))
      : await verifyNativeUsdcReceipt(provider,hash,from,to,BigInt(units))
    return {state:'finalized',confirmations,receipt:verified}
  } catch {
    return {state:'unverified (check finality and transfer details)',confirmations}
  }
}
