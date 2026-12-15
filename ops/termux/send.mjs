import {Contract, Interface, JsonRpcProvider, Transaction, ZeroAddress, getAddress, formatUnits, parseUnits, toQuantity} from 'ethers'
import {createInterface} from 'node:readline/promises'
import {appendFileSync, mkdirSync, readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'

const env = process.env
const dir = homedir() + '/.u7-send'
const history = dir + '/history.jsonl'
const abi = new Interface(['function balanceOf(address) view returns(uint256)',
  'function symbol() view returns(string)', 'function decimals() view returns(uint8)',
  'function transfer(address,uint256) returns(bool)', 'event Transfer(address indexed from,address indexed to,uint256 value)'])
const networks = [
  [1,'Ethereum','ETH','https://ethereum-rpc.publicnode.com',[
    ['USDC',6,'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'],
    ['DAI',18,'0x6b175474e89094c44da98b954eedeac495271d0f'],
    ['USDT',6,'0xdac17f958d2ee523a2206206994597c13d831ec7']]],
  [43114,'Avalanche (balances only)','AVAX','https://api.avax.network/ext/bc/C/rpc',[
    ['USDC',6,'0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e']]]
]
class Stop extends Error {}
function check(ok,message) { if (!ok) throw new Stop(message) }
export function address(s) {
  check(/^0x[0-9a-fA-F]{40}$/.test(s),'Expected a full EVM address')
  const a = getAddress(s)
  check(a !== ZeroAddress,'Zero address rejected')
  return a
}
export function amount(s,d) {
  check(/^(0|[1-9]\d*)(\.\d+)?$/.test(s) && (s.split('.')[1]?.length ?? 0)<=d,'Invalid precision or amount')
  const n = parseUnits(s,d)
  check(n>0n && n<2n**256n,'Amount out of range')
  return n
}
export function verify(raw,tx,from) {
  const signed = Transaction.from(raw)
  check(signed.from===from && signed.unsignedSerialized===Transaction.from(tx).unsignedSerialized,
    'Signer or transaction differs from approval')
  return signed.hash
}
function save(row) {
  mkdirSync(dir,{recursive:true,mode:0o700})
  appendFileSync(history,JSON.stringify({...row,time:new Date().toISOString()})+'\n',{mode:0o600,flush:true})
}
// Circle's mainnet contract list, scoped to supported EVM inventory networks.
const usdc=new Map([
  [1,networks[0][4][0][2]],[43114,networks[1][4][0][2]],
  [42161,'0xaf88d065e77c8cc2239327c5edb3a432268e5831'],
  [8453,'0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'],
  [10,'0x0b2c639c533813f4aa9d7837caf62653d097ff85'],
  [137,'0x3c499c542cef5e3811e1192ce70d8cc03d5c3359']
])
export function imported(data) {
  const records=Array.isArray(data)?data:data?.observations
  check(Array.isArray(records) && records.every(r=>typeof r?.symbol==='string' && r.symbol.trim()),
    'Expected a UNIFIED7 observations export or array of asset records with symbol')
  return {generatedAt:data.generatedAt,observations:records.map(r=>({
    ...r, source:'LOCAL IMPORT',availableAmount:null
  }))}
}
async function circle(local=false) {
  const data=await authenticatedRead('/api/circle/balances',local)
  check(data.success && data.status==='LIVE_PROVIDER_RESPONSE' && Array.isArray(data.balances),
    'Circle live balances unavailable')
  return {generatedAt:data.observedAt,observations:data.balances.map(b=>({
    source:'PROVIDER_API',network:'Circle '+b.profileType,symbol:b.currency,
    amount:b.amount,providerAccountRef:b.providerAccountRef,observedAt:b.observedAt
  }))}
}
export function readTarget(path,local=false) {
  check(['/api/v1/wallets','/api/assets/unified','/api/circle/balances'].includes(path),'Unsupported read')
  const key=path==='/api/v1/wallets'?'INTEGRATION_KEY_FILE':'SESSION_FILE'
  return {url:(local?'http://127.0.0.1:3000':'https://sovereigns.ca')+path,
    setting:(local?'U7_LOCAL_':'U7_')+key}
}
async function authenticatedRead(path,local=false) {
  const {url,setting}=readTarget(path,local)
  check(env[setting],'Set '+setting+' to the matching protected credential file')
  const token=readFileSync(env[setting],'utf8').trim()
  check(token && !/\s/.test(token),'Invalid credential file')
  const res=await fetch(url,{
    headers:{Authorization:'Bearer '+token},
    signal:AbortSignal.timeout(30000),cache:'no-store',redirect:'error'
  })
  check(res.ok,'Account API unavailable (HTTP '+res.status+')')
  return res.json()
}
export function walletLines(data) {
  check(Array.isArray(data.wallets),'Invalid registry response')
  const clean=v=>String(v??'unknown').replace(/[\p{Cc}\p{Cf}]/gu,'?')
  const lines=['Ledger records as of '+clean(data.dataAsOf)+' | spendability unknown']
  for(const w of data.wallets) {
    lines.push([w.id,w.asset,w.ledgerBalance].map(clean).join(' | '))
    for(const network of ['ethereum','bitcoin','solana']) {
      if(w.addresses?.[network]) lines.push('  '+network+' '+clean(w.addresses[network]))
    }
  }
  return [...lines,'Wallet records: '+data.wallets.length]
}
async function snapshot(local=false) {
  const data=await authenticatedRead('/api/assets/unified',local)
  const {success,observations}=data
  check(success && Array.isArray(observations),'Invalid account inventory')
  return data
}
export function assetLines(data) {
  const clean=value=>String(value??'unknown').replace(/[\p{Cc}\p{Cf}]/gu,'?')
  const lines=['Inventory as of '+clean(data.generatedAt)+(data.cache?' (cached snapshot)':''),
    'Observations only. Spendable amounts require a transfer quote.']
  for(const r of data.observations) {
    const fields=[r.source,r.network,r.chainId??'—',r.symbol,r.amount,r.address??r.walletRecordId??r.providerAccountRef,r.contractAddress??'—',r.observedAt]
    const price=r.priceUsd
    const value=price*Number(r.amount)
    if(Number.isFinite(price) && price>0 && /^-?\d+(\.\d+)?$/.test(r.amount) && Number.isFinite(value))
      fields.push('USD/unit '+price,'approx USD '+value.toPrecision(8),'priced '+clean(r.priceObservedAt))
    else fields.push('USD unknown')
    if(usdc.has(r.chainId) && usdc.get(r.chainId)===String(r.contractAddress).toLowerCase()) fields.push('native USDC contract')
    fields.push('spendable unknown')
    if(r.source==='PROVIDER_API' && !String(r.network).startsWith('Circle ') && r.availableAmount!=null) fields.push('provider available '+clean(r.availableAmount))
    else fields.push('available unknown')
    lines.push(fields.map(clean).join(' | '))
  }
  lines.push('Records: '+data.observations.length)
  for(const n of data.networks??[]) lines.push([n.network,n.status,'errors',n.errors].map(clean).join(' '))
  for(const [provider,status] of Object.entries(data.providerStatuses??{})) lines.push(clean(provider)+' '+clean(status))
  return lines
}
export function eligible(available,observations) {
  return available.filter(a=>observations.some(r=>r.source==='ONCHAIN_RPC' &&
    Number(r.chainId)===1 && String(r.address).toLowerCase()===a.toLowerCase()))
}
async function registeredAccounts() {
  const available=await accounts()
  if (!env.U7_SESSION_FILE) return available
  return eligible(available,(await snapshot()).observations)
}
async function status() {
  try {
    const res=await fetch('http://127.0.0.1:3000/api/runtime-readiness',{redirect:'error',signal:AbortSignal.timeout(3000)})
    const r=await res.json()
    console.log('Local runtime:',res.ok && r.isReady===true && r.status==='ready' && r.process==='alive'?'ready':'not ready')
  } catch { console.log('Local runtime unavailable') }
  for(const key of ['U7_LOCAL_SESSION_FILE','U7_LOCAL_INTEGRATION_KEY_FILE','U7_INTEGRATION_KEY_FILE'])
    console.log(key,env[key]?'configured':'unset')
  try {
    const res=await fetch('https://sovereigns.ca/api/healthz',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
    const h=await res.json()
    console.log('Hosted financial readiness:',res.ok && h.service==='unified7' && h.status==='alive' &&
      h.financialReady===true && !['studio','recovery'].includes(h.mode)?'reported ready':'unavailable or unconfirmed')
  } catch { console.log('Hosted health unavailable') }
  console.log('Session file:',env.U7_SESSION_FILE?'configured':'unset')
  if(!env.U7_SIGNER_RPC) return console.log('Local signer unset')
  const available=await accounts()
  console.log('Signer accounts:',available.length)
  if(env.U7_SESSION_FILE) console.log('Ethereum inventory matches:',eligible(available,(await snapshot()).observations).length)
}
async function accounts() {
  const url = new URL(env.U7_SIGNER_RPC)
  check(url.hostname==='127.0.0.1' && ['http:','https:'].includes(url.protocol),'Signer must be local')
  return (await signerCall('eth_accounts',[])).map(address)
}
async function signerCall(method,params) {
  const res = await fetch(env.U7_SIGNER_RPC,{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
  const data = await res.json()
  check(res.ok && data.id===1 && !data.error,'Local signer declined or unavailable')
  return data.result
}
async function inventory(p,from,native,tokens) {
  const rows=[{symbol:native,d:18,balance:await p.getBalance(from,'pending')}]
  for(const [symbol,d,contract] of tokens) {
    try {
      const token = new Contract(address(contract),abi,p)
      check(await p.getCode(contract)!=='0x' && await token.symbol()===symbol &&
        await token.decimals()===BigInt(d),'Contract mismatch')
      rows.push({symbol,d,contract:address(contract),balance:await token.balanceOf(from,{blockTag:'pending'})})
    } catch { console.log(symbol,'unavailable or invalid') }
  }
  for(const r of rows) console.log(r.symbol,formatUnits(r.balance,r.d),r.contract??'native')
  return rows
}
async function chain(p,id) {
  check(BigInt(await p.send('eth_chainId',[]))===BigInt(id),'RPC chain mismatch')
}
async function monitor(p,row) {
  const {hash,from,to,contract,units}=row
  for(;;await sleep(12000)) {
    await chain(p,1)
    const r=await p.getTransactionReceipt(hash)
    if(!r) {
      const tx=await p.getTransaction(hash)
      console.log(!tx?'Not visible to RPC':tx.blockNumber==null?'Pending at RPC':'Awaiting receipt')
      continue
    }
    check(r.hash===hash && r.from===from && r.to===(contract||to) && [0,1].includes(r.status),'Receipt mismatch')
    const included=await p.getTransaction(hash)
    check(included && included.hash===hash && included.blockHash===r.blockHash && included.from===from &&
      included.to===(contract||to) && included.chainId===1n && included.nonce===row.nonce &&
      included.data===(contract?abi.encodeFunctionData('transfer',[to,BigInt(units)]):'0x') &&
      included.value===(contract?0n:BigInt(units)),'Inclusion differs from recorded intent')
    const count=await r.confirmations()
    console.log('Block',r.blockNumber,'confirmations',count,r.status?'executed':'reverted','fee ETH',formatUnits(r.fee,18))
    const finalized=await p.getBlock('finalized').catch(()=>null)
    if(!finalized || finalized.number<r.blockNumber || (await p.getBlock(r.blockNumber))?.hash!==r.blockHash) {
      console.log('Finality unverified. Ctrl-C stops monitoring only.')
      continue
    }
    const matched=!contract || r.logs.some(l=>{
      if(l.address!==contract) return false
      const event=abi.parseLog(l)
      return event?.name==='Transfer' && event.args[0]===from && event.args[1]===to && String(event.args[2])===units
    })
    const state=!r.status?'finalized revert':matched?'finalized transfer':'finalized without expected transfer event'
    save({...row,state,block:r.blockNumber,blockHash:r.blockHash,confirmations:count,feeWei:String(r.fee)})
    console.log(state)
    if(r.status && matched && env.U7_SESSION_FILE) {
      const res=await fetch('https://sovereigns.ca/api/assets/eth-receipts',{method:'POST',redirect:'error',
        signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+readFileSync(env.U7_SESSION_FILE,'utf8').trim(),
        'Content-Type':'application/json'},body:JSON.stringify({hash})}).catch(()=>null)
      console.log(res?.ok && (await res.json()).hash===hash?'UNIFIED7 receipt synchronized':'Sync unconfirmed')
    } else console.log('Local history only')
    return
  }
}
async function run() {
  if (process.argv.length===3 && process.argv[2]==='--wallet') {
    await import('./wallet.mjs')
    return
  }
  const rl=createInterface({input:process.stdin,output:process.stdout})
  const ask=async q=>(await rl.question(q+' ')).trim()
  async function menu(title,items) {
    items.forEach((v,i)=>console.log(i+1,v))
    const i=Number(await ask(title))-1
    check(Number.isInteger(i)&&items[i]!==undefined,'Invalid selection')
    return i
  }
  let p
  try {
    const args=process.argv.slice(2)
    const local=args[0]==='--local'
    if(local) args.shift()
    const [action,arg]=args
    check(!local || ['--wallets','--assets','--circle'].includes(action),'Local mode supports only --wallets, --assets or --circle')
    if(action==='--wallets') return console.log(walletLines(await authenticatedRead('/api/v1/wallets',local)).join('\n'))
    if(action==='--watch') {
      const wallet=address(arg)
      for(const [id,name,native,fallback,tokens] of networks) {
        const rpc=env['EVM_RPC_URL_'+id] || fallback
        check(new URL(rpc).protocol==='https:' || new URL(rpc).hostname==='127.0.0.1','Unsafe RPC')
        const provider=new JsonRpcProvider(rpc,id,{staticNetwork:true,cacheTimeout:-1,batchMaxCount:1})
        try {
          await chain(provider,id)
          console.log(name,'pending balances only, spendability unknown')
          await inventory(provider,wallet,native,tokens)
        } catch { console.log(name,'unavailable'); process.exitCode=1 }
        finally { provider.destroy() }
      }
      return
    }
    if(action==='--status') return await status()
    if(action==='--circle') return console.log(assetLines(await circle(local)).join('\n'))
    if(action==='--import') {
      check(arg,'Supply a registry JSON file')
      return console.log(assetLines(imported(JSON.parse(readFileSync(arg,'utf8')))).join('\n'))
    }
    if(action==='--assets') return console.log(assetLines(await snapshot(local)).join('\n'))
    if(action==='--history') return console.log(readFileSync(history,'utf8'))
    const resume=action==='--resume'
    check(!action || resume,'Usage: u7-send [--local] [--wallets | --watch ADDRESS | --status | --assets | --circle | --import FILE | --history | --resume HASH]')
    let from
    if(!resume) {
      check(env.U7_SIGNER_RPC,'Set U7_SIGNER_RPC to your existing local signing service (127.0.0.1). No keys accepted.')
      const wallets=await registeredAccounts()
      check(wallets.length,'No registered signer accounts')
      from=wallets[await menu('Source wallet',wallets)]
    }
    const [id,name,native,fallback,tokens]=networks[resume?0:await menu('Network',networks.map(n=>n[1]))]
    const rpc=env['EVM_RPC_URL_'+id] || fallback
    check(new URL(rpc).protocol==='https:' || new URL(rpc).hostname==='127.0.0.1','Unsafe RPC')
    p=new JsonRpcProvider(rpc,id,{cacheTimeout:-1,batchMaxCount:1})
    await chain(p,id)
    if(resume) {
      const row=readFileSync(history,'utf8').trim().split('\n').map(s=>JSON.parse(s)).find(x=>x.hash===arg)
      check(row && /^0x[\da-f]{64}$/.test(arg),'Unknown local hash')
      await monitor(p,row)
      return await inventory(p,row.from,native,tokens)
    }
    const rows=await inventory(p,from,native,tokens)
    check(id===1,'Avalanche requires Trust Mesh authorization')
    const {symbol,d,contract,balance}=rows[await menu('Asset',rows.map(r=>r.symbol))]
    let saved=[]
    try { saved=JSON.parse(readFileSync(env.U7_RECIPIENTS_FILE||dir+'/recipients.json','utf8')).map(address) }
    catch(e) { if(env.U7_RECIPIENTS_FILE||e.code!=='ENOENT') throw e }
    const index=await menu('Recipient',[...saved,'Enter address'])
    const to=saved[index]??address(await ask('Destination'))
    check(to!==from && !tokens.some(t=>address(t[2])===to),'Self or token contract destination rejected')
    const units=amount(await ask('Amount in '+symbol),d)
    const data=contract?abi.encodeFunctionData('transfer',[to,units]):'0x'
    const request={from,to:contract||to,data,value:contract?0n:units}
    const gasLimit=(await p.estimateGas(request)*12n+9n)/10n
    const {maxFeePerGas,maxPriorityFeePerGas}=await p.getFeeData()
    check(maxFeePerGas && maxPriorityFeePerGas!=null,'Missing fee data')
    const cap=gasLimit*maxFeePerGas
    const spendable=rows[0].balance<cap?0n:contract?balance:balance-cap
    console.log('Maximum ETH fee',formatUnits(cap,18),'Spendable',formatUnits(spendable,d),symbol)
    check(units<=spendable,'Insufficient pending balance or gas')
    const {from:sender,...body}=request
    const tx={...body,chainId:1,type:2,gasLimit,maxFeePerGas,maxPriorityFeePerGas,nonce:await p.getTransactionCount(from,'pending')}
    async function simulate() {
      await chain(p,id)
      check(await p.getTransactionCount(from,'pending')===tx.nonce,'Nonce changed')
      check(await p.getBalance(from,'pending')>=cap+tx.value,'Gas or transfer funds changed')
      const result=await p.call({...tx,from,blockTag:'pending'})
      if(contract && !(symbol==='USDT' && result==='0x')) check(abi.decodeFunctionResult('transfer',result)[0]===true,'Token rejected transfer')
    }
    await simulate()
    console.log(name,from,'→',to,formatUnits(units,d),symbol,contract??'native','nonce',tx.nonce,'gas',String(gasLimit),'max wei/gas',String(maxFeePerGas),'priority wei/gas',String(maxPriorityFeePerGas))
    if(await p.getCode(to)!=='0x') console.log('Warning: destination has executable code.')
    const start=Date.now()
    check(await ask('Type SEND to sign and broadcast')==='SEND','Cancelled')
    check((await registeredAccounts()).includes(sender),'Account unavailable')
    const params={from,to:tx.to,data,gas:toQuantity(gasLimit)}
    for(const k of ['type','chainId','nonce','maxFeePerGas','maxPriorityFeePerGas','value']) params[k]=toQuantity(tx[k])
    const signed=await signerCall('eth_signTransaction',[params])
    const raw=signed.raw??signed
    const hash=verify(raw,tx,from)
    await simulate()
    check(Date.now()-start<120000,'Approval expired')
    const row={hash,from,to,contract,symbol,units:String(units),nonce:tx.nonce,chainId:id}
    save({...row,state:'signed, submission unknown'})
    console.log('Signed hash',hash,'Resume monitoring with u7-send --resume',hash)
    check(await p.send('eth_sendRawTransaction',[raw])===hash,'RPC hash mismatch. Check status before retrying.')
    console.log('RPC accepted',hash)
    save({...row,state:'submitted'})
    await monitor(p,row)
    await inventory(p,from,native,tokens)
  } finally { rl.close(); p?.destroy() }
}
if(import.meta.url===pathToFileURL(process.argv[1]).href) run().catch(e=>{
  console.error(e instanceof Stop?e.message:'Stopped. Check signer, address, RPC, simulation or history. If a hash appeared, resume before retrying.')
  process.exitCode=1
})
