import assert from 'node:assert/strict';
import { processReceivingPartyConfirmation } from '../src/lib/realtime-confirmation-engine.js';

await assert.rejects(processReceivingPartyConfirmation({
  txId: 'fixture-transaction', receivingPartyName: 'Fixture', receivingPartyEmail: 'fixture@example.invalid',
  amount: 1, currency: 'CAD', channel: 'LYNX_RTGS',
}), /EXTERNAL_SETTLEMENT_CONFIRMATION_UNAVAILABLE/);
console.log('PASS: recipient acknowledgment cannot be synthesized without external settlement confirmation.');
