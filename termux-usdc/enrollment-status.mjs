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
const fields = (v, names) => object(v) && names.every(n => typeof v[n] === 'string' && v[n].length > 0)

export function classifyEnrollment(record) {
  if (!object(record) || typeof record.from !== 'string' ||
      !/^0x[0-9a-fA-F]{40}$/.test(record.from) ||
      !fields(record.binding, ['alias','challenge']) ||
      !fields(record.box, ['salt','ciphertextHex','saltHex','ivHex']) ||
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

export function inspectEnrollment(home=homedir()) {
  let fd, data
  try {
    // Refuse aliases to unrelated locations and avoid opening special files.
    const base = join(home,'.unified7')
    const dir = join(base,'usdc')
    const file = join(dir,'wallet.json')
    for (const p of [base,dir]) {
      const info = lstatSync(p)
      if (!info.isDirectory() || info.isSymbolicLink()) return UNSAFE
    }
    if (typeof constants.O_NOFOLLOW !== 'number' || typeof constants.O_NONBLOCK !== 'number')
      return UNSAFE
    fd = openSync(file,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const meta = fstatSync(fd)
    if (!meta.isFile() || (meta.mode & 0o077) !== 0 ||
        (typeof process.getuid === 'function' && meta.uid !== process.getuid()) ||
        meta.size < 1 || meta.size > LIMIT) return UNSAFE
    data = Buffer.alloc(LIMIT+1)
    let used = 0
    while (used < data.length) {
      const n = readSync(fd,data,used,data.length-used,null)
      if (!n) break
      used += n
    }
    if (used > LIMIT || used !== meta.size) return UNSAFE
    return classifyEnrollment(JSON.parse(data.toString('utf8',0,used)))
  } catch (e) {
    return e?.code === 'ENOENT' ? 'NOT_FOUND' : UNSAFE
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
