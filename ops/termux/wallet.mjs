import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync,existsSync,renameSync} from 'node:fs'
import {homedir} from 'node:os'
import {spawn} from 'node:child_process'
import {address,amount} from './send.mjs'
import {requireTermuxRuntime} from './runtime.mjs'

requireTermuxRuntime()

const dir=homedir()+'/.u7-send/'
const file=process.env.U7_RECIPIENTS_FILE || dir+'recipients.json'
const recipients=existsSync(file)?JSON.parse(readFileSync(file,'utf8')).map(address):[]
const draft=existsSync(dir+'draft.json')?JSON.parse(readFileSync(dir+'draft.json','utf8')):null
if(draft) {
  if(draft.symbol!=='USDC'||draft.chainId!==1) throw Error('Invalid draft')
  amount(draft.amount,6)
  recipients.unshift(address(draft.to))
}
const root='/'+randomBytes(24).toString('hex')+'/'
const files=new Map([['',['text/html',readFileSync(new URL('wallet.html',import.meta.url))]],
  ['wallet.js',['text/javascript',readFileSync(new URL('wallet.js',import.meta.url))]],
  ['ethers.js',['text/javascript',readFileSync(new URL('node_modules/ethers/dist/ethers.umd.min.js',import.meta.url))]],
  ['choices',['application/json',JSON.stringify({recipients:[...new Set(recipients)],amount:draft?.amount})]]])
const server=createServer((req,res)=>{
  const entry=req.method==='GET' && req.headers.host===host && req.url.startsWith(root) && files.get(req.url.slice(root.length))
  if(!entry){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':entry[0]+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
  res.end(entry[1])
})
let host
server.listen(0,'127.0.0.1',()=>{
  host='127.0.0.1:'+server.address().port
  if(draft) renameSync(dir+'draft.json',dir+'draft-'+Date.now()+'.opened')
  const url='http://'+host+root
  console.log('Open in your wallet browser on this phone. Keep this link private. Ctrl-C closes access.\n'+url)
  if(process.argv[2]!=='--no-open') spawn('termux-open-url',[url],{stdio:'ignore'}).on('error',()=>{})
  setTimeout(()=>server.close(),30*60_000).unref()
})
