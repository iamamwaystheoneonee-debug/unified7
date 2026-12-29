import {createHash,randomBytes,scryptSync} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {getAddress,Transaction,Wallet} from 'ethers'
import {decryptSecrets,encryptSecrets,createDeterministicSigner,verifyWalletSignerForExecution} from './vault-storage.ts'

function stretch(pin,salt,device) {
  if (typeof pin !== 'string' || !/^\d{8,32}$/.test(pin)) throw Error('PIN length')
  if (typeof device !== 'string' || device.length < 32 || typeof salt !== 'string' ||
      !/^[a-f0-9]{64}$/.test(salt)) throw Error('Invalid device binding')
  const input = Buffer.from(pin+device)
  let key
  try {
    key = scryptSync(input,salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024})
    return key.toString('hex')
  } finally {
    input.fill(0)
    key?.fill(0)
  }
}

export async function seal(pin,secrets,from,device) {
  const salt = randomBytes(32).toString('hex')
  const encrypted = await encryptSecrets({secrets,from},stretch(pin,salt,device))
  return {salt,...encrypted}
}

export async function unlock(pin,box,from,device) {
  const {salt,ciphertextHex,saltHex,ivHex} = box
  const data = await decryptSecrets(ciphertextHex,saltHex,ivHex,stretch(pin,salt,device))
  if (data.from !== from) throw Error('Registration changed')
  return data.secrets
}

export async function openExport(record,password,from) {
  if (record.vaultVersion !== 1 || record.kdf !== 'PBKDF2-SHA256' ||
      record.iterations !== 100000 || getAddress(record.metadata.address) !== from)
    throw Error('Vault registration mismatch')
  return decryptSecrets(record.ciphertextHex,record.saltHex,record.ivHex,password)
}

export async function authorize(secrets,from) {
  const signer = createDeterministicSigner(secrets.mnemonic?.trim() || secrets.privateKey,
    secrets.customFields?.derivationPath)
  if (signer.address !== from || (secrets.privateKey && new Wallet(secrets.privateKey).address !== from))
    throw Error('Signer mismatch')
  await verifyWalletSignerForExecution(signer,{expectedAuthority:from,
    connectedWalletAddress:signer.address,operationContext:'UNIFIED7_TERMUX_ETHEREUM_USDC'})
  return signer
}

export function verifySigned(raw,tx,from) {
  const signed = Transaction.from(raw)
  if (signed.from !== from || signed.unsignedSerialized !== Transaction.from(tx).unsignedSerialized)
    throw Error('Signed transaction differs from approval')
  return signed.hash
}

function keystore(args,input) {
  const bin = '/data/data/com.termux/files/usr/bin'
  return execFileSync(bin+'/termux-keystore',args,{
    input,timeout:20000,stdio:['pipe','pipe','ignore'],
    env:{...process.env,PATH:bin+':/system/bin',BASH_ENV:'',ENV:''}
  })
}

// The Termux API exposes signing, not encryption. Bind the KDF to a
// deterministic RSA PKCS#1 signature over a random installation challenge.
export function deviceBinding() {
  const alias = 'u7-'+randomBytes(16).toString('hex')
  const challenge = randomBytes(32).toString('hex')
  keystore(['generate',alias,'-a','RSA','-s','2048'])
  const binding = {alias,challenge}
  const first = deviceSecret(binding)
  const entry = JSON.parse(keystore(['list','-d']).toString()).find(key=>key.alias === alias)
  if (!entry) throw Error('Missing key')
  return {binding,device:first,hardware:typeof entry.inside_secure_hardware === 'boolean' ? entry.inside_secure_hardware : 'unknown'}
}

export function deviceSecret({alias,challenge}) {
  if (typeof alias !== 'string' || typeof challenge !== 'string' || !/^u7-[a-f0-9]{32}$/.test(alias) || !/^[a-f0-9]{64}$/.test(challenge)) throw Error('Invalid binding')
  const signature = keystore(['sign',alias,'SHA256withRSA'],'UNIFIED7-PIN-v1/'+challenge)
  try {
    if (signature.length !== 256) throw Error('Keystore unavailable')
    return createHash('sha256').update(signature).digest('hex')
  } finally {
    signature.fill(0)
  }
}

export function reserveAttempt(state,now) {
  if (!Number.isSafeInteger(now) || now < 0 || now > Number.MAX_SAFE_INTEGER-900000 ||
      !Number.isSafeInteger(state.count) || state.count < 0 || state.count > 5 ||
      !Number.isSafeInteger(state.until) || (state.count === 5 ? state.until <= 0 : state.until !== 0) ||
      now < state.until) throw Error('Locked')
  const count = state.count % 5 + 1
  return {count,until:count === 5 ? now+900000 : 0}
}
