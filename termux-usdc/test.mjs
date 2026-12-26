import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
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
test('historical registration resolves the original linked EVM address without mutating records',()=>{
  const db = {users:[{id:'owner',status:'ACTIVE_VERIFIED'}],
    wallets:[{userId:'owner',type:'EVM',address:from,status:'SPENDABLE_ACTIVE'}]}
  const original = JSON.stringify(db)
  assert.equal(registered(db),from)
  assert.equal(JSON.stringify(db),original)
  assert.equal(registered({...db,wallets:[{...db.wallets[0],address:from.toLowerCase()}]}),from)
  const legacy = db.wallets[0]
  for (const bad of [
    {...db,users:[]},
    {...db,users:[db.users[0],{id:'other',status:'ACTIVE_VERIFIED'}]},
    {...db,users:[{id:'owner',status:'INACTIVE'}]},
    {...db,wallets:[{...legacy,userId:'other'}]},
    {...db,wallets:[{...legacy,status:'WATCH_ONLY'}]},
    {...db,wallets:[{...legacy,type:'SOL'}]},
    {...db,wallets:[{...legacy,address:'malformed'}]},
    {...db,wallets:[{...legacy,address:'0x'+'0'.repeat(40)}]},
    {...db,wallets:[{...legacy,address:ETHEREUM_USDC}]},
    {...db,wallets:[legacy,{...legacy,address:to}]},
    {...db,wallets:[{...legacy,identityLocked:false}]},
    {...db,wallets:[{...legacy,assetSymbol:'ETH',identityLocked:false}]},
    {...db,wallets:[{...legacy,publicAddressEthereum:to}]},
    {...db,wallets:[{...legacy,productionMode:'test'}]},
    {...db,wallets:[legacy,{userId:'owner',assetSymbol:'ETH',identityLocked:true,
      blockchainLinked:true,productionMode:'live',publicAddressEthereum:to}]}
  ]) assert.throws(()=>registered(bad))
})

test('CLI discovers the preserved registration and rejects conflicting recovery files before setup',()=>{
  const home = mkdtempSync(join(tmpdir(),'u7-registration-test-'))
  try {
    const base = join(home,'.unified7','usdc')
    const recovery = join(home,'unified7-recovery-source','registration')
    mkdirSync(base,{recursive:true})
    mkdirSync(recovery,{recursive:true})
    const database = join(recovery,'database.json')
    const fixture = {users:[{id:'owner',status:'ACTIVE_VERIFIED'}],
      wallets:[{userId:'owner',type:'EVM',address:from,status:'SPENDABLE_ACTIVE'}]}
    const original = JSON.stringify(fixture)
    writeFileSync(database,original)
    const run = () => spawnSync(process.execPath,[fileURLToPath(new URL('./main.mjs',import.meta.url)),'setup'],
      {env:{...process.env,HOME:home},encoding:'utf8',timeout:10000,stdio:['ignore','pipe','pipe']})
    const result = run()
    assert.ifError(result.error)
    assert.equal(result.status,1)
    assert.ok(result.stdout.includes('registered Ethereum address '+from))
    assert.match(result.stderr,/Matching encrypted browser vault export required/)
    assert.equal(existsSync(join(base,'wallet.json')),false)
    assert.equal(readFileSync(database,'utf8'),original)
    const second = join(home,'unified7-recovery-20261201-000000')
    mkdirSync(second)
    writeFileSync(join(second,'database.json'),JSON.stringify({...fixture,wallets:[{...fixture.wallets[0],address:to}]}))
    const conflict = run()
    assert.ifError(conflict.error)
    assert.equal(conflict.status,1)
    assert.match(conflict.stderr,/Cannot verify registration from recovery records/)
    assert.doesNotMatch(conflict.stdout,/registered Ethereum address/)
    assert.equal(existsSync(join(base,'wallet.json')),false)
  } finally { rmSync(home,{recursive:true,force:true}) }
})

test('encrypted browser export, registration, device and PIN binding',async()=>{
  const pass = crypto.randomUUID()
  const record = {vaultVersion:1,kdf:'PBKDF2-SHA256',iterations:100000,metadata:{address:from},
    ...await encryptSecrets({privateKey:signer.privateKey},pass)}
  await assert.rejects(openExport(record,pass,to))
  const historical = registered({users:[{id:'owner',status:'ACTIVE_VERIFIED'}],
    wallets:[{userId:'owner',type:'EVM',address:from,status:'SPENDABLE_ACTIVE'}]})
  assert.equal(historical,from)
  const secrets = await openExport(record,pass,historical)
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
