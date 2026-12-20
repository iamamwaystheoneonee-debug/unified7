import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTermuxRuntime, requireTermuxRuntime } from './runtime.mjs'

test('accepts a Node runtime installed inside the standard Termux home', () => {
  assert.equal(isTermuxRuntime({
    PREFIX: '/data/data/com.termux/files/usr',
    HOME: '/data/data/com.termux/files/home'
  }, '/data/data/com.termux/files/usr/bin/node'), true)
})

test('accepts Android user storage Termux path', () => {
  assert.equal(isTermuxRuntime({
    PREFIX: '/data/user/0/com.termux/files/usr',
    HOME: '/data/user/0/com.termux/files/home'
  }, '/data/user/0/com.termux/files/usr/bin/node'), true)
})

test('rejects desktop Node, another Android app prefix and outside executable', () => {
  assert.equal(isTermuxRuntime({ PREFIX: '/usr', HOME: '/root' }, '/usr/bin/node'), false)
  assert.equal(isTermuxRuntime({
    PREFIX: '/data/data/com.other/files/usr', HOME: '/data/data/com.other/files/home'
  }, '/data/data/com.other/files/usr/bin/node'), false)
  assert.equal(isTermuxRuntime({
    PREFIX: '/data/data/com.termux/files/usr', HOME: '/data/data/com.termux/files/home'
  }, '/usr/bin/node'), false)
  assert.throws(() => requireTermuxRuntime({ PREFIX: '/usr', HOME: '/root' }, '/usr/bin/node'), /only inside Termux/)
})
