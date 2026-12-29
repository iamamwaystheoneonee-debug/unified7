import assert from 'node:assert/strict';
import express from 'express';
import { aiRouter } from '../api/routes/aiRoutes.js';

process.env.GEMINI_API_KEY = '';

const app = express();
app.use(express.json());
app.use('/api/v1/ai', aiRouter);

const server = app.listen(0, '127.0.0.1');

try {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== 'string', 'Test API should bind to an ephemeral local port');

  const base = 'http://127.0.0.1:' + address.port + '/api/v1/ai';
  for (const method of ['GET','DELETE']) {
    const denied = await fetch(base + '/memory?owner=fixture', {method});
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get('cache-control') ?? '', /no-store/);
    assert.deepEqual(await denied.json(), {success:false,error:'UNAUTHORIZED_ACCESS'});
  }
  for (const remember of [true, 'true', false]) {
    const noSession = await fetch(base + '/chat', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({message:'Test', remember, owner:'fixture', user:{id:'fixture'}})
    });
    assert.equal(noSession.status, remember === true ? 401 : 503);
    const payload = await noSession.json() as {error?:string};
    assert.equal(payload.error, remember === true ? 'UNAUTHORIZED_ACCESS' : 'AI_NOT_CONFIGURED');
  }

  const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Explain proof of stake.' })
  });
  const result = await response.json() as { success?: boolean; error?: string; reply?: string };

  assert.equal(response.status, 503);
  assert.equal(result.success, false);
  assert.equal(result.error, 'AI_NOT_CONFIGURED');
  assert.equal(result.reply, undefined, 'An unconfigured assistant must not return fabricated advice');

  const invalidResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'x'.repeat(4001) })
  });
  assert.equal(invalidResponse.status, 413);

  const marketResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/ai/market-intelligence`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  const marketResult = await marketResponse.json() as { success?: boolean; error?: string };
  assert.equal(marketResponse.status, 503);
  assert.equal(marketResult.success, false);
  assert.equal(marketResult.error, 'MARKET_DATA_NOT_CONNECTED');
  assert.equal((marketResult as { data?: unknown }).data, undefined, 'Market signals must not be generated without verified feeds');
  console.log('AI chat fails closed when its provider is not configured.');
} finally {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
