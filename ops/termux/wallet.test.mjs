import {test} from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import * as ethers from 'ethers'

const from='0x1111111111111111111111111111111111111111'
const dest='0x2222222222222222222222222222222222222222'
const hash='0x'+'3'.repeat(64)
const token='0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const abi=new ethers.Interface(['event Transfer(address indexed from,address indexed to,uint256 value)'])
async function setup(balance=10n**18n,matched=true){
  const sent=[]
  const elements={}
  for(const id of ['asset','saved','to','amount','action','status','info','full'])
    elements[id]={value:'',add(item){if(!this.value)this.value=item.value}}
  elements.asset.value='USDC'
  class Mock extends ethers.BrowserProvider{
    async getBalance(){return balance}
    async getFeeData(){return {maxFeePerGas:10n,maxPriorityFeePerGas:1n}}
    async getCode(){return '0x'}
    async estimateGas(){return 50000n}
    async call(){return ethers.zeroPadValue('0x01',32)}
    async getBlock(){return {number:42,hash}}
    async getTransaction(){return {...sent[0],value:0n,chainId:1n,to:ethers.getAddress(token)}}
    async waitForTransaction(){
      const log=abi.encodeEventLog('Transfer',[from,dest,100000000n])
      return {status:1,logs:matched?[{...log,address:token}]:[],blockHash:hash,blockNumber:42,fee:1n}
    }
  }
  const ethereum={request:async ({method,params})=>{
    if(method==='eth_chainId')return '0x1'
    if(method==='eth_requestAccounts')return [from]
    assert.equal(method,'eth_sendTransaction')
    sent.push(params[0]);return hash
  }}
  vm.runInNewContext(readFileSync(new URL('wallet.js',import.meta.url),'utf8'),{
    document:{getElementById:k=>elements[k]},window:{ethereum},
    ethers:{...ethers,BrowserProvider:Mock,Contract:class{async balanceOf(){return 100000000n}}},
    Option:class{constructor(_,value){this.value=value}},
    fetch:async()=>({json:async()=>({amount:'100',recipients:[dest]})})
  })
  await new Promise(resolve=>setImmediate(resolve))
  return {...elements,sent}
}
test('review first, one Ethereum send, verify finality and transfer event',async()=>{
  const {action,sent,status}=await setup()
  await action.onclick()
  assert.equal(sent.length,0)
  await Promise.all([action.onclick(),action.onclick()])
  assert.equal(sent.length,1)
  assert.equal(sent[0].chainId,'0x1')
  assert.equal(sent[0].to,token)
  assert.equal(sent[0].gas,'0xea60')
  assert.match(status.textContent,/Finalized/)
})
test('insufficient ETH prevents submission',async()=>{
  const {action,sent,status}=await setup(0n)
  await action.onclick()
  assert.equal(sent.length,0)
  assert.match(status.textContent,/Insufficient ETH/)
})
test('missing transfer event never reports completion or retries',async()=>{
  const {action,sent,status}=await setup(undefined,false)
  await action.onclick();await action.onclick();await action.onclick()
  assert.equal(sent.length,1)
  assert.match(status.textContent,/unverified/)
})
