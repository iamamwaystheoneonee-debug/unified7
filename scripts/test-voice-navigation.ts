import assert from 'node:assert/strict';
import { resolveVoiceNavigation } from '../src/lib/voice-navigation.js';

assert.equal(resolveVoiceNavigation(' Open portfolio. '), 'dashboard');
assert.equal(resolveVoiceNavigation('open transactions'), 'history');
assert.equal(resolveVoiceNavigation('OPEN SECRETS'), 'secrets-manager');
assert.equal(resolveVoiceNavigation('review security permissions'), 'api');
assert.equal(resolveVoiceNavigation('open settings'), 'profile');
assert.equal(resolveVoiceNavigation('cash out $500 to Manulife'), null);
assert.equal(resolveVoiceNavigation('issue a virtual card'), null);
assert.equal(resolveVoiceNavigation('buy bitcoin'), null);
assert.equal(resolveVoiceNavigation('execute a transfer'), null);
assert.equal(resolveVoiceNavigation(''), null);

console.log('Voice navigation accepts only explicit page-navigation commands.');
