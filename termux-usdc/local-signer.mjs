import {getAddress,hexlify,toQuantity,toUtf8Bytes} from 'ethers'
import {verifyWalletSignerForExecution} from './vault-storage.ts'

export function localBinding(env) {
  const url = new URL(env.U7_SIGNER_RPC)
  if (url.hostname !== '127.0.0.1' || !['http:','https:'].includes(url.protocol) ||
      url.username || url.password || url.hash) throw Error('Invalid local signer')
  // Never downgrade a session-scoped installation to an unscoped signer.
  // The older session route requires sending a bearer credential off device.
  if (env.U7_SESSION_FILE) throw Error('Hosted session required')
  return {url:url.href}
}

export async function localSigner(binding,from) {
  const {url} = localBinding({U7_SIGNER_RPC:binding.url,U7_SESSION_FILE:process.env.U7_SESSION_FILE})
  let id = 0
  async function rpc(method,params) {
    const requestId = ++id
    const response = await fetch(url,{
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})
    })
    if (!response.ok) throw Error('Signer unavailable')
    const reply = await response.json()
    if (reply.id !== requestId || reply.error || reply.result == null) throw Error('Signer declined')
    return reply.result
  }
  async function checkAccount() {
    const accounts = await rpc('eth_accounts',[])
    if (!Array.isArray(accounts) || !accounts.some(a=>getAddress(a) === from))
      throw Error('Account unavailable')
    if (BigInt(await rpc('eth_chainId',[])) !== 1n) throw Error('Wrong network')
  }
  await checkAccount()
  const signer = {
    address:from,
    getAddress:async()=>from,
    signMessage:message=>rpc('personal_sign',[hexlify(toUtf8Bytes(message)),from]),
    async signTransaction(tx) {
      if (tx.chainId !== 1 || tx.type !== 2) throw Error('Unsupported transaction')
      await checkAccount()
      const params = {from,to:tx.to,data:tx.data,gas:toQuantity(tx.gasLimit)}
      for (const field of ['type','chainId','nonce','maxFeePerGas','maxPriorityFeePerGas','value'])
        params[field] = toQuantity(tx[field])
      const result = await rpc('eth_signTransaction',[params])
      return result.raw ?? result
    }
  }
  await verifyWalletSignerForExecution(signer,{expectedAuthority:from,
    connectedWalletAddress:from,operationContext:'UNIFIED7_TERMUX_ETHEREUM_USDC'})
  return signer
}
