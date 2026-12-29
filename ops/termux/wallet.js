'use strict'
const $=id=>document.getElementById(id)
const fields=['asset','saved','to','amount'].map($)
const [asset,saved,to,input]=fields
const button=$('action'), statusBox=$('status'), info=$('info')
const tokens={
  USDC:['0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',6],
  DAI:['0x6b175474e89094c44da98b954eedeac495271d0f',18],
  USDT:['0xdac17f958d2ee523a2206206994597c13d831ec7',6],
  ETH:[null,18]
}
const abi=new ethers.Interface(['function balanceOf(address) view returns(uint256)','function transfer(address,uint256) returns(bool)','event Transfer(address indexed from,address indexed to,uint256 value)'])
let quote,provider,busy=false,submitted=false
function requireCheck(ok,msg){if(!ok)throw new Error(msg)}
function reset(){
  quote=null
  button.textContent='Connect and check fees'
  if(!busy&&!submitted){info.textContent='Gas is paid from your ETH balance.';statusBox.textContent=''}
  $('full').textContent=saved.value||to.value
  to.hidden=!!saved.value
}
asset.onchange=()=>{input.value='';reset()}
saved.onchange=to.oninput=input.oninput=reset
async function prepare(){
  const wallet=window.ethereum
  requireCheck(wallet?.request,'Open the private Termux link in a wallet browser that supports Ethereum.')
  const [from]=await wallet.request({method:'eth_requestAccounts'})
  requireCheck(from && await wallet.request({method:'eth_chainId'})==='0x1','Select Ethereum mainnet in your wallet.')
  provider ??= new ethers.BrowserProvider(wallet,1,{cacheTimeout:-1})
  const dest=ethers.getAddress(saved.value||to.value.trim())
  const symbol=asset.value,[contract,d]=tokens[symbol]
  requireCheck(dest!==ethers.ZeroAddress && dest.toLowerCase()!==from.toLowerCase() &&
    !Object.values(tokens).some(([a])=>a===dest.toLowerCase()),'Check the recipient address.')
  requireCheck(/^(0|[1-9]\d*)(\.\d+)?$/.test(input.value),'Enter a positive amount.')
  const units=ethers.parseUnits(input.value,d)
  requireCheck(units>0n,'Enter a positive amount.')
  const tx={from,to:contract||dest,value:contract?0n:units,data:contract?abi.encodeFunctionData('transfer',[dest,units]):'0x'}
  const [eth,balance,fees,code]=await Promise.all([provider.getBalance(from,'pending'),
    contract?new ethers.Contract(contract,abi,provider).balanceOf(from,{blockTag:'pending'}):null,
    provider.getFeeData(),provider.getCode(dest)])
  requireCheck(!contract||balance>=units,'Insufficient '+symbol+' balance.')
  requireCheck(fees.maxFeePerGas && fees.maxPriorityFeePerGas!=null,'Fee quote unavailable.')
  const [gas,result]=await Promise.all([provider.estimateGas(tx),provider.call(tx)])
  requireCheck(!contract||(symbol==='USDT'&&result==='0x')||result===ethers.zeroPadValue('0x01',32),'Transfer simulation failed.')
  tx.gasLimit=(gas*12n+9n)/10n
  tx.maxFeePerGas=fees.maxFeePerGas
  tx.maxPriorityFeePerGas=fees.maxPriorityFeePerGas
  const cap=tx.gasLimit*tx.maxFeePerGas
  requireCheck(eth>=tx.value+cap,'Insufficient ETH. Maximum gas cost '+ethers.formatEther(cap)+' ETH.')
  const summary=ethers.formatUnits(units,d)+' '+symbol+' on Ethereum\nFrom '+from+'\nTo '+dest+
    (code==='0x'?'':'\nWarning: recipient has executable code.')+'\nMaximum network fee '+ethers.formatEther(cap)+' ETH'
  return {tx,summary,dest,contract,units,cap,code}
}
async function track(hash,q){
  const receipt=await provider.waitForTransaction(hash,1,300000)
  requireCheck(receipt?.status===1,'Transaction reverted or unconfirmed.')
  const tx=await provider.getTransaction(hash)
  requireCheck(tx && tx.chainId===1n && tx.from===ethers.getAddress(q.tx.from) && tx.to===ethers.getAddress(q.tx.to) &&
    tx.value===q.tx.value && tx.data===q.tx.data,'Transaction details differ from the request.')
  if(q.contract)requireCheck(receipt.logs.some(l=>{
    if(l.address.toLowerCase()!==q.contract)return false
    const e=abi.parseLog(l)
    return e?.name==='Transfer'&&e.args[0]===tx.from&&e.args[1]===q.dest&&e.args[2]===q.units
  }),'Transfer event not verified.')
  statusBox.textContent='Included. Waiting for finality.\n'+hash
  for(;;){
    const block=await provider.getBlock('finalized')
    requireCheck(block,'Finality unavailable.')
    if(block.number>=receipt.blockNumber)break
    await new Promise(resolve=>setTimeout(resolve,15000))
  }
  requireCheck((await provider.getBlock(receipt.blockNumber))?.hash===receipt.blockHash,'Block changed.')
  statusBox.textContent='Finalized · fee '+ethers.formatEther(receipt.fee)+' ETH\n'+hash
}
button.onclick=async()=>{
  if(busy||submitted)return
  busy=true
  for(const el of [...fields,button])el.disabled=true
  let hash
  try{
    statusBox.textContent='Checking wallet, balances and gas…'
    const q=await prepare()
    info.textContent=q.summary
    if(!quote||quote.tx.from!==q.tx.from||quote.cap<q.cap||quote.code!==q.code||quote.tx.data!==q.tx.data||
       quote.tx.to!==q.tx.to||quote.tx.value!==q.tx.value){
      quote=q;button.textContent='Send · approve in wallet';statusBox.textContent='Review the details above.';return
    }
    const request=provider.getRpcTransaction({...q.tx,chainId:1,type:2})
    submitted=true
    button.textContent='Check your wallet'
    hash=await window.ethereum.request({method:'eth_sendTransaction',params:[request]})
    requireCheck(/^0x[0-9a-f]{64}$/i.test(hash),'Missing transaction hash.')
    statusBox.textContent='Submitted. Keep this page open.\n'+hash
    await track(hash,q)
  }catch(e){
    if(!hash&&e.code===4001)submitted=false
    statusBox.textContent=submitted?'Check wallet activity before retrying. Finality unverified.\n'+(hash||''):
      e.code?'Wallet or network check failed. Check the address, amount and Ethereum connection.':e.message
    if(!submitted){quote=null;button.textContent='Check again'}
  }finally{
    busy=false
    if(!submitted)for(const el of [...fields,button])el.disabled=false
  }
}
fetch('choices').then(r=>r.json()).then(data=>{
  for(const a of data.recipients)saved.add(new Option(a,a))
  saved.add(new Option('Enter an address',''))
  input.value=data.amount||''
  reset()
  button.disabled=false
}).catch(()=>{statusBox.textContent='Reopen u7 send to reload recipients.'})
