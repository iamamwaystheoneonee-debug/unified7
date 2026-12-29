import { constants, closeSync, fstatSync, lstatSync, openSync, readSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// This diagnostic never opens a signer, unlocks or decrypts a vault, reads a
// session file, contacts an endpoint, or writes anything. Its fixed labels
// describe envelope format/configuration only, not ownership or authority.
const LIMIT = 1024 * 1024
const UNKNOWN = 'UNRECOGNIZED_ENVELOPE'
const UNSAFE = 'UNAVAILABLE_OR_UNSAFE'
const labels = new Set(['NOT_FOUND', UNKNOWN, UNSAFE, 'LEGACY_ENCRYPTED_ENVELOPE_UNVERIFIED', 'SEALED_V2_SOURCE_UNVERIFIED'])
const object = v => !!v && typeof v === 'object' && !Array.isArray(v)
const hex = (v, length) => typeof v === 'string' && v.length === length && !/[^a-f0-9]/.test(v)
const ciphertext = v => typeof v === 'string' && v.length >= 34 && v.length % 2 === 0 && !/[^a-f0-9]/.test(v)

export function classifyEnrollment(record) {
  if (!object(record) || typeof record.from !== 'string' ||
      record.from.length !== 42 || !/^0x[0-9a-fA-F]{40}$/.test(record.from) ||
      !object(record.binding) || typeof record.binding.alias !== 'string' ||
      !record.binding.alias.startsWith('u7-') || !hex(record.binding.alias.slice(3),32) ||
      !hex(record.binding.challenge,64) || !object(record.box) ||
      !hex(record.box.salt,64) || !hex(record.box.saltHex,32) ||
      !hex(record.box.ivHex,24) || !ciphertext(record.box.ciphertextHex) ||
      !Array.isArray(record.contacts)) return UNKNOWN
  // In December 18's archived v2, the source is INSIDE the encrypted box.
  // The public envelope cannot tell loopback-source from browser-source.
  if (record.version === 2) return 'SEALED_V2_SOURCE_UNVERIFIED'
  if (!Object.hasOwn(record,'version')) return 'LEGACY_ENCRYPTED_ENVELOPE_UNVERIFIED'
  return UNKNOWN
}

export function classifySignerConfiguration(value) {
  if (!value) return 'UNSET'
  if (typeof value !== 'string' || value.trim() !== value || !/^https?:\/\/127\.0\.0\.1(?::\d{1,5})?(?:\/[^?#\s\\]*)?$/.test(value))
    return 'UNSUPPORTED_CONFIGURATION'
  try {
    const url = new URL(value)
    if (url.hostname !== '127.0.0.1' || url.username || url.password || url.hash || url.search)
      return 'UNSUPPORTED_CONFIGURATION'
    return 'LOOPBACK_CONFIGURED_UNVERIFIED'
  } catch { return 'UNSUPPORTED_CONFIGURATION' }
}

// Stable owned locations only. Read-only inspection must not follow links,
// inspect another user's data, or report a directory/file replaced mid-read.
const statOptions = {bigint:true}
const stableIdentity = (before,after) => ['dev','ino','uid','gid','mode','size','nlink','mtimeNs','ctimeNs']
  .every(key=>before[key] === after[key])
const safeDirectory = (meta,uid) => meta.isDirectory() && !meta.isSymbolicLink() &&
  meta.uid === uid && (meta.mode & 0o022n) === 0n
const safeFile = (meta,uid) => meta.isFile() && !meta.isSymbolicLink() && meta.uid === uid &&
  meta.nlink === 1n && (meta.mode & 0o077n) === 0n && meta.size > 0n && meta.size <= BigInt(LIMIT)

export function inspectEnrollment(home=homedir()) {
  let fd, data, observed=false
  try {
    if (typeof process.getuid !== 'function' ||
        typeof constants.O_NOFOLLOW !== 'number' || typeof constants.O_NONBLOCK !== 'number') return UNSAFE
    const uid = BigInt(process.getuid())
    const base = join(home,'.unified7')
    const dir = join(base,'usdc')
    const file = join(dir,'wallet.json')
    const parents = []
    for (const path of [base,dir]) {
      const meta=lstatSync(path,statOptions)
      if (!safeDirectory(meta,uid)) return UNSAFE
      parents.push({path,meta})
    }
    const pre = lstatSync(file,statOptions)
    observed=true
    if (!safeFile(pre,uid)) return UNSAFE
    const parentsStable = ()=>parents.every(({path,meta})=>{
      const now=lstatSync(path,statOptions)
      return safeDirectory(now,uid) && stableIdentity(meta,now)
    })
    const sameFile = meta=>safeFile(meta,uid) && stableIdentity(pre,meta)
    fd = openSync(file,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    if (!sameFile(fstatSync(fd,statOptions)) || !parentsStable() ||
        !sameFile(lstatSync(file,statOptions))) return UNSAFE
    data = Buffer.alloc(LIMIT+1)
    let used = 0
    while (used < data.length) {
      const n = readSync(fd,data,used,data.length-used,null)
      if (!n) break
      used += n
    }
    if (used > LIMIT || BigInt(used) !== pre.size || !sameFile(fstatSync(fd,statOptions)) ||
        !parentsStable() || !sameFile(lstatSync(file,statOptions))) return UNSAFE
    return classifyEnrollment(JSON.parse(data.toString('utf8',0,used)))
  } catch (e) {
    return !observed && e?.code === 'ENOENT' ? 'NOT_FOUND' : UNSAFE
  } finally {
    data?.fill(0)
    if (fd !== undefined) { try { closeSync(fd) } catch { /* No diagnostics contain paths or data. */ } }
  }
}

export function enrollmentStatus(env=process.env, enrollment=inspectEnrollment()) {
  return {
    enrollment:labels.has(enrollment) ? enrollment : UNKNOWN,
    signerConfiguration:classifySignerConfiguration(env.U7_SIGNER_RPC),
    hostedSessionConfigured:Boolean(env.U7_SESSION_FILE),
    localSessionConfigured:Boolean(env.U7_LOCAL_SESSION_FILE),
    signingAuthority:'NOT_VERIFIED',
    spendability:'NOT_VERIFIED'
  }
}

// Unlike u7 or its installer, this entry point cannot perform setup/login.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 2) {
    console.error('Usage: node termux-usdc/enrollment-status.mjs')
    process.exitCode=2
  } else console.log(JSON.stringify(enrollmentStatus(),null,2))
}
