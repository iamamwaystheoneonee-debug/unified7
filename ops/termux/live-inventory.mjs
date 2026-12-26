import {pathToFileURL} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import {requireTermuxRuntime} from './runtime.mjs'

/** Private authenticated monitor; no credentials, network or file operations of its own. */
export async function liveInventory({ read, write, wait, terminal, format, now = () => new Date().toISOString() }) {
  if (!terminal) throw new Error('Live inventory requires a private interactive terminal; do not redirect it to a log.')
  for (;;) {
    const data = await read()
    if (data?.success !== true || !Array.isArray(data.observations)) throw new Error('Authenticated inventory unavailable')
    write(['UNIFIED7 LIVE INVENTORY | '+now(), ...format(data), 'Next refresh in 5 minutes; Ctrl-C exits.'].join('\n'))
    await wait(300000)
  }
}

async function main() {
  requireTermuxRuntime()
  if (process.argv.length !== 2) throw new Error('Unexpected arguments')
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Private interactive terminal required')
  const {snapshot,assetLines} = await import('./send.mjs')
  return liveInventory({read:()=>snapshot(true),write:value=>console.log(value),wait:sleep,
    terminal:true,format:assetLines})
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(()=>{
    console.error('Private inventory stopped. Verify native Termux, local server and existing authenticated U7_LOCAL_SESSION_FILE; no new authorization or balance inferred.')
    process.exitCode=1
  })
}
