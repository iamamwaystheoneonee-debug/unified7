import assert from 'node:assert/strict';
import { createRateLimiter } from '../src/lib/distributed-rate-limiter.js';

function invoke(middleware: any, req: any) {
  let nextCalled = false;
  let responseStatus = 200;
  let responseBody: any;
  const listeners: Record<string, Function> = {};
  const res: any = {
    status(code: number) { responseStatus = code; return this; },
    json(body: any) { responseBody = body; return this; },
    setHeader() {},
    once(event: string, callback: Function) { listeners[event] = callback; return this; },
    get statusCode() { return responseStatus; }
  };
  middleware(req, res, () => { nextCalled = true; });
  return {
    nextCalled,
    status: responseStatus,
    body: responseBody,
    finish(statusCode = responseStatus) {
      responseStatus = statusCode;
      listeners.finish?.();
    }
  };
}

const limiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 2,
  keyGenerator: (req: any) => String(req.user?.id || req.ip)
});

const userA = { user: { id: 'user-a' }, ip: '127.0.0.1' };
const userB = { user: { id: 'user-b' }, ip: '127.0.0.1' };

const first = invoke(limiter, userA);
assert.equal(first.nextCalled, true, 'First request should pass.');
first.finish();

const second = invoke(limiter, userA);
assert.equal(second.nextCalled, true, 'Second request should pass at the configured limit.');
second.finish();

const blocked = invoke(limiter, userA);
assert.equal(blocked.nextCalled, false, 'Third request should be blocked.');
assert.equal(blocked.status, 429, 'Blocked request should receive HTTP 429.');
assert.equal(blocked.body?.error, 'RATE_LIMIT_EXCEEDED');

const isolated = invoke(limiter, userB);
assert.equal(isolated.nextCalled, true, 'A separate authenticated user should have an independent bucket.');
isolated.finish();

console.log('Process-local rate limiter regression tests passed.');
