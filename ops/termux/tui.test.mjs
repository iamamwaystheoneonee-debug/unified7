import test from 'node:test'
import assert from 'node:assert/strict'
import {renderPanel} from './tui.mjs'

test('TUI panel renders a boxed title and preserves full addresses by wrapping',()=>{
  const address='0x'+'a'.repeat(40)
  const output=renderPanel('UNIFIED7 WALLET',['NETWORK: Ethereum Mainnet',address],38)
  assert.match(output,/╔═+╗/)
  assert.match(output,/UNIFIED7 WALLET/)
  assert.match(output,/NETWORK: Ethereum Mainnet/)
  const body=output.split('\n').filter(line=>line.startsWith('║ '))
    .map(line=>line.slice(2,-2).trim()).join('')
  assert.ok(body.includes(address))
})

test('TUI panel bounds width and never injects terminal control sequences',()=>{
  const output=renderPanel('STATUS',['safe\u001b[2J'],100)
  assert.ok(!output.includes('\u001b'))
  assert.ok(output.split('\n').every(line=>line.length<=80))
})
