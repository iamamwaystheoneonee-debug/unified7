import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialAppTab } from './u7-entry-route.ts';

test('U7 opens the existing wallet view', () => {
  assert.equal(initialAppTab('/u7'), 'wallet');
  assert.equal(initialAppTab('/u7/'), 'wallet');
});
test('normal app and unrelated routes keep the dashboard', () => {
  for (const path of ['/', '/u70', '/u7/assets', '/banking-hub']) {
    assert.equal(initialAppTab(path), 'dashboard');
  }
});
