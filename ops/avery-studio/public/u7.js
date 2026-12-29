'use strict'
const message = document.getElementById('status')
const address = /^0x[0-9a-f]{40}$/i

function download(record) {
  let recipients = []
  try {
    const saved = JSON.parse(localStorage.getItem('cb_addresses') || '[]')
    recipients = saved.filter(a => a && a.id !== 'addr-yield-hub' &&
      ['USDC','ETH'].includes(a.coinSymbol) && address.test(a.address))
      .map(a => ({coinSymbol:a.coinSymbol,address:a.address,label:String(a.label || 'Saved recipient')}))
  } catch { message.textContent = 'Recipient list unavailable. Exporting the encrypted vault only.' }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify({record,recipients})],{type:'application/json'}))
  link.download = 'u7-vault.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

function show(records) {
  let count = 0
  for (const item of records) {
    const {vaultVersion,kdf,iterations,saltHex,ivHex,ciphertextHex,metadata} = item
    if (!address.test(metadata?.address) || vaultVersion !== 1 || kdf !== 'PBKDF2-SHA256' ||
        iterations !== 100000 || !/^[a-f0-9]{32}$/i.test(saltHex) || !/^[a-f0-9]{24}$/i.test(ivHex) ||
        !/^[a-f0-9]{32,}$/i.test(ciphertextHex)) continue
    const record = {vaultVersion,kdf,iterations,saltHex,ivHex,ciphertextHex,metadata:{address:metadata.address}}
    const button = document.createElement('button')
    button.textContent = 'Download · '+metadata.address
    button.onclick = ()=>download(record)
    document.getElementById('choices').append(button)
    count++
  }
  message.textContent = count ? 'Verify the full address before downloading.' :
    'No compatible vault found. Use the original browser, profile and exact site address where you saved the wallet.'
}

try {
  const request = indexedDB.open('SovereignKeyVaultDB')
  request.onupgradeneeded = ()=>request.transaction.abort()
  request.onerror = ()=>show([])
  request.onsuccess = ()=>{
    const db = request.result
    try {
      const records = db.transaction('encrypted_vaults','readonly').objectStore('encrypted_vaults').getAll()
      records.onsuccess = ()=>show(records.result)
      records.onerror = ()=>show([])
    } catch { show([]) }
    finally { db.close() }
  }
} catch { show([]) }
