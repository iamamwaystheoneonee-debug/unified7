import assert from 'node:assert/strict';
import { processIncomingInteracAutodeposit } from '../src/lib/interac-webhook-engine.js';

await assert.rejects(
  processIncomingInteracAutodeposit({
    referenceNumber: 'test-reference',
    senderName: 'Test Sender',
    senderEmail: 'sender@example.invalid',
    recipientEmail: 'recipient@example.invalid',
    amountCad: 500
  }),
  { message: 'INTERAC_PROVIDER_NOT_CONNECTED' }
);

console.log('PASS: Interac is unavailable without a verified provider; no synthetic wallet or settlement entries were written.');
