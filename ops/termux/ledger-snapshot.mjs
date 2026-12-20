// Local recovery only. This never writes the ledger or changes wallet keys.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { chmodSync, closeSync, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

function writeExclusive(path, bytes) {
  const fd=openSync(path,'wx',0o600)
  try { writeFileSync(fd,bytes); fsyncSync(fd) } finally { closeSync(fd) }
}
const header=Buffer.from('U7LEDGER1')
function verify(file,keyPath) {
  const data=readFileSync(file)
  if(!data.subarray(0,header.length).equals(header)) throw Error('Invalid backup format')
  const decipher=createDecipheriv('aes-256-gcm',readFileSync(keyPath),data.subarray(header.length,header.length+12))
  decipher.setAAD(header)
  decipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([decipher.update(data.subarray(header.length+12,-16)),decipher.final()])
}
const [action,file,key]=process.argv.slice(2)
if(action==='verify' && file && key) {
  verify(file,key)
  console.log('Authenticated decryption passed')
} else if(action==='create' && file && !key) {
  const source=readFileSync(file)
  if (!source.length) throw Error('Empty ledger')
  const root=join(homedir(),'.unified7')
  const backups=join(root,'ledger-backups')
  const keys=join(root,'ledger-keys')
  for(const dir of [backups,keys]) mkdirSync(dir,{mode:0o700,recursive:true})
  const dir=mkdtempSync(join(backups,'snapshot-'))
  chmodSync(dir,0o700)
  const keyPath=join(keys,dir.split('/').pop()+'.key')
  const target=join(dir,'ledger.gcm')
  const secret=randomBytes(32)
  const nonce=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',secret,nonce)
  cipher.setAAD(header)
  const payload=Buffer.concat([header,nonce,cipher.update(source),cipher.final(),cipher.getAuthTag()])
  writeExclusive(keyPath,secret)
  writeExclusive(target,payload)
  if (!verify(target,keyPath).equals(source) || !readFileSync(file).equals(source)) throw Error('Snapshot mismatch')
  console.log('Authenticated byte comparison passed',target)
} else throw Error('Use create LEDGER or verify SNAPSHOT KEY')
