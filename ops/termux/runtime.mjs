import path from 'node:path'

const prefixes = [
  '/data/data/com.termux/files/usr',
  '/data/user/0/com.termux/files/usr'
]

export function isTermuxRuntime(env = process.env, execPath = process.execPath) {
  const prefix = path.resolve(env.PREFIX || '')
  const executable = path.resolve(execPath)
  const home = path.resolve(env.HOME || '')
  return prefixes.some(root => prefix === root && executable.startsWith(root + '/bin/') &&
    (home === root.replace(/\/usr$/, '/home') || home.startsWith(root.replace(/\/usr$/, '/home') + '/')))
}

export function requireTermuxRuntime(env = process.env, execPath = process.execPath) {
  if (!isTermuxRuntime(env, execPath)) {
    throw new Error('U7 wallet operations are available only inside Termux on this device.')
  }
}
