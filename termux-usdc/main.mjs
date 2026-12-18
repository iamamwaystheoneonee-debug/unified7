import {isatty} from "node:tty"
import {openSync,closeSync,readSync,readFileSync,writeFileSync,existsSync,renameSync,appendFileSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {homedir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {JsonRpcProvider,formatEther,formatUnits,getAddress,ZeroAddress} from 'ethers'
import {ETHEREUM_USDC} from './native-usdc-receipt.ts'
import {localBinding,localSigner} from './local-signer.mjs'
import {circleBalances} from './circle.mjs'
import {registered,recipients,intent,snapshot,quote,status} from './wallet.mjs'
import {deviceBinding,deviceSecret,authorize,seal,unlock,openExport,reserveAttempt,verifySigned} from './security.mjs'

process.umask(0o077)
const home = homedir()
process.chdir(home+'/.unified7/usdc')
const read = file => JSON.parse(readFileSync(file,'utf8'))
const json = value => JSON.stringify(value,(_,v)=>typeof v === 'bigint'?String(v):v)
function save(file,value) {
  writeFileSync(file+'.new',json(value),{mode:0o600,flush:true})
  renameSync(file+'.new',file)
}
function terminal(action) {
  if (!isatty(0) || !isatty(1)) throw Error('Terminal required')
  const fd = openSync('/dev/tty','r')
  const stty = (...args) => execFileSync('stty',args,{stdio:[fd,'pipe','ignore']})
  const previous = stty('-g').toString().trim()
  try {
    return action(fd,stty)
  } finally {
    stty(previous)
    closeSync(fd)
  }
}

function ask(prompt,hidden=false) {
  return terminal((fd,stty)=>{
    const buf = Buffer.alloc(4096)
    try {
      if (hidden) stty('-echo','-isig','-icanon','min','1','time','0')
      process.stdout.write(prompt+' ')
      let n = 0
      do {
        const bytes = readSync(fd,buf,n,hidden ? 1 : buf.length,null)
        if (!bytes || buf[n] === 3 || buf[n] === 4) throw Error('Cancelled')
        if (hidden && [8,127].includes(buf[n])) { n=Math.max(0,n-1); continue }
        n += bytes
      } while (hidden && n < buf.length && buf[n-1] !== 10)
      if (!n || buf[n-1] !== 10 || buf.includes(3)) throw Error('Cancelled')
      return buf.toString('utf8',0,n-1)
    } finally {
      buf.fill(0)
      if (hidden) console.log()
    }
  })
}

function approve() {
  return terminal((fd,stty)=>{
    const input = Buffer.alloc(256)
    stty('-echo','-icanon','-isig','min','0','time','3')
    // Reject queued keystrokes and multiline pastes before arming Send.
    if (readSync(fd,input,0,input.length,null)) return false
    process.stdout.write('[S] Send    [any other key] Cancel ')
    for (let i=0;i<60;i++) {
      const n = readSync(fd,input,0,input.length,null)
      if (n) {
        console.log()
        return n === 1 && (input[0] === 83 || input[0] === 115)
      }
      if (i === 0) stty('min','0','time','10')
    }
    return false
  })
}

function registration() {
  const paths = readdirSync(home).filter(n=>/^unified7-recovery-\d{8}-\d{6}$/.test(n))
    .map(n=>home+'/'+n+'/database.json').filter(p=>existsSync(p))
  if (!paths.length) paths.push(ask('Path to existing UNIFIED7 registration database.json'))
  const addresses = new Set(paths.map(p=>registered(read(p))))
  if (addresses.size !== 1) throw Error('Conflicting registrations')
  return [...addresses][0]
}

const reset = {count:0,until:0}
let stage = 'Cannot verify registration from recovery records.'
async function browserSource(from) {
  stage = 'Matching encrypted browser vault export required. No PIN enrolled.'
  const dirs = [home+'/.unified7/usdc',home+'/storage/downloads','/sdcard/Download']
  const candidates = []
  for (const dir of dirs) {
    let names
    try { names = readdirSync(dir) } catch { continue }
    for (const name of names.filter(n=>/^(u7-vault( \(\d+\))?|keystore-[a-z0-9-]+)\.json$/i.test(n))) {
      try {
        const bundle = read(dir+'/'+name)
        const record = bundle.record ?? bundle
        if (getAddress(record.metadata.address) === from && record.vaultVersion === 1 &&
            !candidates.some(c=>c.key === record.ciphertextHex))
          candidates.push({path:dir+'/'+name,key:record.ciphertextHex})
      } catch { /* Ignore unrelated files. The selected vault must pass authentication. */ }
    }
  }
  if (!candidates.length) console.log('U7_SIGNER_RPC is unset. No matching encrypted file in Termux storage or Downloads. Open https://sovereigns.ca/u7 in the original wallet browser to export an encrypted backup. Never enter a key or seed.')
  const file = candidates.length === 1 ? candidates[0].path : ask('Encrypted vault export file path (u7-vault.json)')
  const bundle = read(file)
  const record = bundle.record ?? bundle
  stage = 'Vault address or passphrase mismatch. Setup incomplete.'
  if (getAddress(record.metadata.address) !== from) throw Error()
  const secrets = await openExport(record,ask('Browser vault passphrase (once)',true),from)
  return {source:{secrets},contacts:recipients(bundle.recipients || [])}
}

async function connect(source,from) {
  if (source.local) {
    stage = process.env.U7_SESSION_FILE
      ? 'Legacy session requires hosted inventory verification. Local-only mode cannot forward its credential.'
      : 'Local signer unavailable or denied eth_accounts, mainnet eth_chainId or the EIP-191 personal_sign challenge.'
    return localSigner(source.local,from)
  }
  stage = 'Browser signer authorization failed.'
  return authorize(source.secrets,from)
}

async function setup(from) {
  stage = process.env.U7_SESSION_FILE ? 'Hosted session scope cannot be checked in local-only mode.' :
    'U7_SIGNER_RPC must be an HTTP(S) signer on 127.0.0.1.'
  const {source,contacts} = process.env.U7_SIGNER_RPC
    ? {source:{local:localBinding(process.env)},contacts:[]}
    : await browserSource(from)
  const signer = await connect(source,from)
  console.log('Signer verified',signer.address)
  stage = 'Choose matching PINs with 8–32 digits.'
  const pin = ask('Create PIN (8–32 digits)',true)
  if (!/^\d{8,32}$/.test(pin) || pin !== ask('Confirm PIN',true)) throw Error()
  stage = 'Android Keystore binding failed. Check Termux:API. Setup incomplete.'
  const {binding,device,hardware} = deviceBinding()
  console.log('Keystore reports hardware protection:',hardware)
  const box = await seal(pin,source,from,device)
  const restored = await unlock(pin,box,from,deviceSecret(binding))
  if (json(restored) !== json(source)) throw Error()
  stage = 'Cannot persist enrollment.'
  save('attempts.json',reset)
  save('wallet.json',{version:2,from,binding,box,contacts})
  console.log('Setup complete. Android Keystore bound.')
}

async function login(wallet) {
  stage = 'PIN locked for 15 minutes after five attempts, or invalid attempt record.'
  const state = read('attempts.json')
  reserveAttempt(state,Date.now())
  const pin = ask('PIN',true)
  stage = 'Android Keystore unavailable.'
  const device = deviceSecret(wallet.binding)
  save('attempts.json',reserveAttempt(state,Date.now()))
  stage = 'Unlock failed. Five failed attempts lock access for 15 minutes.'
  const payload = await unlock(pin,wallet.box,wallet.from,device)
  const source = wallet.version === 2 ? payload : {secrets:payload}
  const secrets = source.secrets ?? {}
  save('attempts.json',reset)
  return {signer:await connect(source,wallet.from),secrets}
}

const provider = new JsonRpcProvider('https://ethereum-rpc.publicnode.com',1,{batchMaxCount:1,cacheTimeout:-1})
async function balances(from) {
  stage = 'Mainnet balance or fee lookup failed.'
  const b = await snapshot(provider,from)
  console.log('Ethereum block',b.blockTag,'• native USDC',ETHEREUM_USDC)
  console.log(formatUnits(b.usdc,6),'USDC •',formatEther(b.eth),'ETH for gas • max',formatUnits(b.fees.maxFeePerGas,9),'gwei/gas')
}

function audit(row) {
  appendFileSync('history.jsonl',json({...row,time:new Date().toISOString()})+'\n',{flush:true,mode:0o600})
}
async function monitor(row) {
  console.log(row.hash,'https://etherscan.io/tx/'+row.hash)
  let last
  for (;;) {
    stage = 'Receipt lookup interrupted. Run u7 to resume. Do not resend.'
    const result = await status(provider,row)
    const summary = result.state+' • confirmations '+(result.confirmations ?? 0)
    if (summary !== last) {
      console.log(summary)
      audit({...row,...result})
      last = summary
    }
    if (result.receipt) {
      console.log(json(result.receipt))
      await balances(row.from)
      return
    }
    await wait(15000)
  }
}

async function main() {
  const mode = process.argv[2]
  if (mode === 'help') return console.log('u7 • Ethereum mainnet USDC and ETH wallet')
  const wallet = existsSync('wallet.json') ? read('wallet.json') : null
  const from = wallet ? getAddress(wallet.from) : registration()
  console.log('UNIFIED7 • registered Ethereum address',from)
  if (mode === 'balance') {
    console.log('Read only. Registration does not prove control.')
    return balances(from)
  }
  if (!wallet) {
    await setup(from)
    return balances(from)
  }
  if (mode === 'setup') return console.log('Already enrolled.')
  const {signer,secrets} = await login(wallet)
  if (mode === 'circle') {
    stage = 'Circle read failed. Check encrypted credentials and provider access.'
    const list = await circleBalances(secrets)
    console.table(list.map(({currency,available,profileType})=>({currency,available,profileType})))
    return
  }
  stage = 'Cannot read local history.'
  const rows = existsSync('history.jsonl') ? readFileSync('history.jsonl','utf8').trim().split('\n').map(JSON.parse) : []
  if (mode === 'history') {
    const transfers = new Map(rows.map(row=>[row.hash,row]))
    if (!transfers.size) console.log('No transactions recorded.')
    for (const row of transfers.values()) {
      const asset = row.asset ?? 'USDC'
      if (!['ETH','USDC'].includes(asset) || !/^0x[a-fA-F0-9]{64}$/.test(row.hash)) throw Error()
      console.log(new Date(row.time).toISOString(),formatUnits(row.units,asset === 'ETH'?18:6),
        asset,'→',getAddress(row.to),json(row.state),'• confirmations',Number(row.confirmations ?? 0))
      console.log('https://etherscan.io/tx/'+row.hash)
    }
    return
  }
  const latest = rows.at(-1)
  if (latest && !['finalized','reverted'].includes(latest.state)) {
    if (latest.from !== from) throw Error()
    return monitor({from,to:latest.to,units:latest.units,asset:latest.asset ?? 'USDC',hash:latest.hash})
  }
  await balances(from)
  stage = 'Invalid asset. Choose USDC or ETH.'
  const choice = ask('Asset [1] USDC  [2] ETH').trim().toUpperCase()
  const asset = choice === '1' ? 'USDC' : choice === '2' ? 'ETH' : choice
  if (!['USDC','ETH'].includes(asset)) throw Error()
  stage = 'Invalid saved recipient list.'
  const path = process.env.U7_RECIPIENTS_FILE || home+'/.u7-send/recipients.json'
  const saved = existsSync(path) ? read(path) : []
  if (!Array.isArray(saved) || !Array.isArray(wallet.contacts)) throw Error()
  const entries = [...wallet.contacts,...saved.map(address=>({address,label:'Saved U7 recipient'}))]
  const contacts = recipients(entries.map(c=>({...c,coinSymbol:asset})))
    .filter(c=>![from,ETHEREUM_USDC,ZeroAddress].includes(c.address))
  contacts.forEach((c,i)=>console.log(i+1,c.label,c.address))
  stage = 'Invalid Ethereum recipient.'
  const input = ask('Recipient address or list number').trim()
  const to = /^\d+$/.test(input) ? contacts[Number(input)-1]?.address : input
  intent(from,to,'1',asset)
  const decimals = asset === 'ETH' ? 18 : 6
  stage = 'Enter a positive '+asset+' amount with up to '+decimals+' decimal places.'
  const transfer = intent(from,to,ask(asset+' amount').trim(),asset)
  stage = 'Cannot quote transfer. Check token balance, ETH for gas and recipient.'
  const tx = await quote(provider,transfer)
  const expires = Date.now()+60000
  console.log('Ethereum mainnet • from',from,'\nSend',formatUnits(transfer.units,decimals),asset,'→',transfer.to,
    '\nMaximum gas charge',formatEther(tx.gasLimit*tx.maxFeePerGas),'ETH')
  stage = 'Approval expired or cancelled. Nothing broadcast.'
  if (!approve() || Date.now()>expires)
    return console.log('Cancelled')
  if ((await provider.getNetwork()).chainId !== 1n ||
      await provider.getTransactionCount(from,'pending') !== tx.nonce || Date.now()>expires) throw Error()
  stage = 'Signing or local audit failed. Nothing broadcast.'
  const raw = await signer.signTransaction(tx)
  if (Date.now()>expires) throw Error()
  const hash = verifySigned(raw,tx,from)
  const row = {...transfer,hash}
  audit({...row,state:'approved',tx})
  console.log('Approved',hash)
  stage = 'Broadcast uncertain. Run u7 to check the saved hash. Do not resend.'
  const sent = await provider.broadcastTransaction(raw)
  if (sent.hash !== hash) throw Error()
  audit({...row,state:'pending'})
  await monitor(row)
}

try { await main() }
catch { console.error(stage); process.exitCode=1 }
finally { provider.destroy() }
