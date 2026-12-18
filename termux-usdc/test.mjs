import test from 'node:test'
import assert from 'node:assert/strict'
import {Wallet,parseUnits} from 'ethers'
import {registered,recipients,intent,snapshot,status,checkGas} from './wallet.mjs'
import {encryptSecrets} from './vault-storage.ts'
import {authorize,seal,unlock,openExport,reserveAttempt,verifySigned} from './security.mjs'
import {ETHEREUM_USDC} from './native-usdc-receipt.ts'

const signer = Wallet.createRandom()
const from = signer.address
const to = Wallet.createRandom().address
test('owner, recipient filtering and exact USDC amounts',()=>{
  const db = {users:[{id:'owner'}],wallets:[{userId:'owner',identityLocked:true,blockchainLinked:true,
    productionMode:'live',assetSymbol:'ETH',publicAddressEthereum:from}]}
  assert.equal(registered(db),from)
  db.wallets[0].userId = 'other'
  assert.throws(()=>registered(db))
  assert.deepEqual(recipients([{coinSymbol:'ETH',address:to,label:'Coinbase',privateKey:'discard'}]),
    [{address:to,label:'Coinbase'}])
  assert.equal(intent(from,to,'0.000001').units,1n)
  for (const bad of ['0','-1','1e2','.2','0.0000001']) assert.throws(()=>intent(from,to,bad))
  for (const bad of [from,ETHEREUM_USDC,'bad']) assert.throws(()=>intent(from,bad,'1'))
})
test('encrypted browser export, registration, device and PIN binding',async()=>{
  const pass = crypto.randomUUID()
  const record = {vaultVersion:1,kdf:'PBKDF2-SHA256',iterations:100000,metadata:{address:from},
    ...await encryptSecrets({privateKey:signer.privateKey},pass)}
  await assert.rejects(openExport(record,pass,to))
  const secrets = await openExport(record,pass,from)
  await assert.rejects(authorize(secrets,to))
  const device = crypto.randomUUID()
  const pin = String(crypto.getRandomValues(new Uint32Array(1))[0]).padStart(10,'0')
  const box = await seal(pin,secrets,from,device)
  await assert.rejects(unlock(pin+'1',box,from,device))
  await assert.rejects(unlock(pin,box,from,crypto.randomUUID()))
  const verified = await authorize(await unlock(pin,box,from,device),from)
  assert.equal(verified.address,from)
  const tx = {chainId:1,type:2,to:ETHEREUM_USDC,gasLimit:80000n,maxFeePerGas:parseUnits('1','gwei'),nonce:1}
  const raw = await verified.signTransaction(tx)
  assert.match(verifySigned(raw,tx,from),/^0x[0-9a-f]{64}$/)
  assert.throws(()=>verifySigned(raw,{...tx,nonce:2},from))
})
test('five attempts persist through cooldown',()=>{
  let state = {count:0,until:0}
  for(let i=0;i<5;i++) state=reserveAttempt(state,100)
  assert.throws(()=>reserveAttempt(state,900099))
  assert.equal(reserveAttempt(state,900100).count,1)
})
test('wrong chain and absent receipts never settle',async()=>{
  const provider = {getNetwork:async()=>({chainId:10n})}
  await assert.rejects(snapshot(provider,from))
  const row = {hash:'0x'+'12'.repeat(32)}
  await assert.rejects(status(provider,row))
  const result = await status({getNetwork:async()=>({chainId:1n}),getTransactionReceipt:async()=>null,
    getTransaction:async()=>null},row)
  assert.equal(result.state,'unknown')
})
test('ETH transfers reserve gas and parse exact wei without USDC rounding',()=>{
  const transfer = intent(from,to,'0.000000000000000001','ETH')
  assert.equal(transfer.units,1n)
  assert.equal(transfer.asset,'ETH')
  assert.equal(intent(from,to,'1').asset,'USDC')
  assert.throws(()=>intent(from,to,'0.0000000000000000001','ETH'))
  assert.throws(()=>intent(from,to,'1','U7D'))
  const fees = {maxFeePerGas:2n,maxPriorityFeePerGas:1n}
  assert.equal(checkGas(21000n,fees,52501n,1n).gasLimit,26250n)
  assert.throws(()=>checkGas(21000n,fees,52500n,1n))
  assert.throws(()=>checkGas(20999n,fees,52501n,0n))
  assert.throws(()=>checkGas(21000n,{...fees,maxPriorityFeePerGas:3n},52501n,1n))
})

import {localBinding,localSigner} from './local-signer.mjs'
import {getBytes} from 'ethers'

test('legacy signer stays local and session restrictions cannot silently disappear',()=>{
  for (const url of ['https://example.org','http://127.0.0.1.example.org','file:///tmp/private','http://user@127.0.0.1'])
    assert.throws(()=>localBinding({U7_SIGNER_RPC:url}))
  assert.throws(()=>localBinding({U7_SIGNER_RPC:'http://127.0.0.1',U7_SESSION_FILE:'session'}))
})

test('existing signer challenge, chain, account recheck and raw transaction verification',async t=>{
  const binding = localBinding({U7_SIGNER_RPC:'http://127.0.0.1:8545/'})
  let active = from
  let chain = '0x1'
  let requested = 0
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,binding.url)
    assert.equal(options.redirect,'error')
    const {id,method,params} = JSON.parse(options.body)
    let result
    switch(method) {
      case 'eth_accounts': result = [active]; break
      case 'eth_chainId': result = chain; break
      case 'personal_sign':
        assert.equal(params[1],from)
        result = await signer.signMessage(getBytes(params[0]))
        break
      case 'eth_signTransaction': {
        requested++
        const {gas,from:sender,...tx} = params[0]
        assert.equal(sender,from)
        result = {raw:await signer.signTransaction({...tx,gasLimit:gas,type:2})}
        break
      }
      default: assert.fail('Unexpected signer method')
    }
    return Response.json({jsonrpc:'2.0',id,result})
  })
  const local = await localSigner(binding,from)
  const tx = {chainId:1,type:2,nonce:0,to,data:'0x',gasLimit:21000n,value:1n,maxFeePerGas:2n,maxPriorityFeePerGas:1n}
  assert.ok(verifySigned(await local.signTransaction(tx),tx,from))
  active = to
  await assert.rejects(local.signTransaction(tx),/Account unavailable/)
  active = from
  chain = '0xa'
  await assert.rejects(local.signTransaction(tx),/Wrong network/)
  assert.equal(requested,1)
})
