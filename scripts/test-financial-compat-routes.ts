import assert from 'node:assert/strict';
import router from '../api/custom-api';

type MockResponse = {
  statusCode: number;
  body: any;
  status(code: number): MockResponse;
  json(value: any): MockResponse;
};

function invoke(method: string, path: string) {
  const stack = (router as any).stack as any[];
  const layer = stack.find((item) =>
    item.route?.path === path && (item.route?.methods?.[method.toLowerCase()] || item.route?.methods?._all)
  );
  assert.ok(layer, `Expected route ${method} ${path} to exist`);
  const handler = layer.route.stack[layer.route.stack.length - 1].handle;
  const response: MockResponse = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
  handler({ method, path, body: {} }, response, (error?: unknown) => {
    if (error) throw error;
  });
  return response;
}

const unavailableRoutes = [
  ['/api/coinbase/send', 'post', 'COINBASE_SEND_ADAPTER_NOT_CONFIGURED'],
  ['/api/coinbase/withdraw', 'post', 'COINBASE_WITHDRAWAL_ADAPTER_NOT_CONFIGURED'],
  ['/api/coinbase/test', 'get', 'COINBASE_CONNECTIVITY_NOT_VERIFIED'],
  ['/api/runtime/config', 'get', 'RUNTIME_CONFIGURATION_NOT_VERIFIED'],
  ['/api/dev/run-tests', 'post', 'TEST_RUNNER_NOT_CONNECTED']
] as const;

for (const [path, method, error] of unavailableRoutes) {
  const result = invoke(method, path);
  assert.equal(result.statusCode, 503, `${method.toUpperCase()} ${path} must fail closed`);
  assert.equal(result.body.success, false);
  assert.equal(result.body.error, error);
  if (path.includes('/send') || path.includes('/withdraw') || path.includes('/deposit')) {
    assert.equal(result.body.status, 'NOT_EXECUTED');
    assert.equal(result.body.ledgerChanged, false);
    assert.equal(result.body.externalExecution, false);
    assert.equal(result.body.txId, undefined, 'must not fabricate a transaction identifier');
  }
}

console.log('Financial compatibility route tests passed: unconfigured send/withdraw, provider health, runtime posture, and test-runner endpoints all fail closed without fabricated success.');
