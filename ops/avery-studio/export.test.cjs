const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const test = require('node:test')

test('Studio only exports encrypted fields and public recipients on user action',async()=>{
  const request = {}, elements = {}
  let button, blob, aborted = false
  const address = '0x'+'a'.repeat(40)
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'public/u7.js'),'utf8'),{
    document:{
      getElementById:id=>elements[id] ??= {append:item=>{button=item}},
      createElement:()=>({click(){}})
    },
    indexedDB:{open:name=>{assert.equal(name,'SovereignKeyVaultDB');return request}},
    localStorage:{getItem:()=>JSON.stringify([{address,coinSymbol:'ETH',privateKey:'excluded'}])},
    URL:{createObjectURL:value=>{blob=value;return 'blob:local'}},Blob,setTimeout(){}
  })
  request.transaction = {abort(){aborted=true}}
  request.onupgradeneeded()
  assert.ok(aborted)
  const records = {result:[{vaultVersion:1,kdf:'PBKDF2-SHA256',iterations:100000,
    saltHex:'ab'.repeat(16),ivHex:'ab'.repeat(12),ciphertextHex:'ab'.repeat(24),
    metadata:{address},extra:'excluded'}]}
  request.result = {
    transaction(store,mode){
      assert.equal(store,'encrypted_vaults')
      assert.equal(mode,'readonly')
      return {objectStore:()=>({getAll:()=>records})}
    },close(){}
  }
  request.onsuccess()
  records.onsuccess()
  assert.equal(blob,undefined)
  button.onclick()
  const data = await blob.text()
  assert.doesNotMatch(data,/excluded/)
  assert.equal(JSON.parse(data).record.metadata.address,address)
  assert.equal(JSON.parse(data).recipients[0].address,address)
})
