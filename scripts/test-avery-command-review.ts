// Run with node --import tsx --test scripts/test-avery-command-review.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { processAveryCommand } from '../src/lib/avery-command-processor.js';

const cases = [
  ['  Principal AUTHORITY, sign a transfer  ', 'profile', 'navigation', /cannot authorize a transaction/i],
  ['Show my deeds and patents', 'profile', 'navigation', /source documents/i],
  ['Review wallet ownership', 'profile', 'navigation', /ownership and legal records/i],
  ['What are my delegation permissions?', 'profile', 'security', /no permissions have changed/i],
  ['Check MFA and authenticator settings', 'profile', 'security', /account settings/i],
  ['Show my Bitcoin balance', 'wallet', 'crypto', /no live confirmation/i],
  ['Review receipts and confirmations', 'wallet', 'crypto', /provider evidence/i],
  ['What is my net worth?', 'dashboard', 'portfolio', /cannot confirm a current valuation/i],
  ['Show business revenue and assets', 'dashboard', 'portfolio', /sources and update times/i]
] as const;

for (const [query, destination, category, caveat] of cases) {
  test(query, () => {
    const result = processAveryCommand(query);
    assert.equal(result.handled, true);
    assert.equal(result.actionTab, destination);
    assert.equal(result.category, category);
    assert.match(result.reply, caveat);
    assert.doesNotMatch(result.reply, /\$|\d|\b(verified|settled|confirmed|spendable)\b/i);
  });
}

for (const verb of ['send','withdraw','transfer','pay','sign','approve','broadcast','execute','swap','purchase','sell','buy']) {
  test(verb + ' takes precedence over wallet and balance queries without execution', () => {
    const result = processAveryCommand('  ' + verb.toUpperCase() + ' 123 USDC from my wallet balance to demo-recipient!');
    assert.deepEqual(Object.keys(result).sort(), ['actionTab', 'category', 'handled', 'reply']);
    assert.equal(result.handled, true);
    assert.equal(result.actionTab, 'send');
    assert.equal(result.category, 'navigation');
    assert.match(result.reply, /not signed or sent/i);
    assert.match(result.reply, /review the network, recipient, asset, amount and fees/i);
    assert.doesNotMatch(result.reply, /123|demo-recipient|approved|executed|settled/i);
  });
}

test('empty input, unrelated phrases and partial word matches do not trigger review', () => {
  for (const query of ['', '   ', 'Hello Avery', 'What is the weather?', 'design', 'sender', 'payment', 'ownerships']) {
    assert.deepEqual(processAveryCommand(query), {handled:false, reply:''}, query);
  }
});
