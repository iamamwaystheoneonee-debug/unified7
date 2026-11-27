import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Google Pay processing route safety boundary', () => {
  const serverSource = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');

  it('registers the sovereign Google Pay processing path exactly once', () => {
    const registrations = serverSource.match(/app\.post\(\s*\[\s*['"]\/api\/sovereign\/googlepay\/process['"]/g) || [];
    expect(registrations).toHaveLength(1);
    expect(serverSource).not.toContain('Process a Google Pay token against sovereign ledger');
  });

  it('routes both public aliases through the same fail-closed handler', () => {
    const registrations = serverSource.match(/app\\.post\\(\\s*\\[\\s*['"]\\/api\\/sovereign\\/googlepay\\/process['"],\\s*['"]\\/api\\/googlepay\\/process['"]\\s*\\],\\s*handleGooglePayProcess\\s*\\)/g) || [];
    expect(registrations).toHaveLength(1);
  });

  it('keeps the registered processor fail-closed until a verified adapter exists', () => {
    const handlerStart = serverSource.indexOf('const handleGooglePayProcess');
    const routeStart = serverSource.indexOf("app.post(['/api/sovereign/googlepay/process'", handlerStart);
    const routeEnd = serverSource.indexOf('\n  // GET /api/wise/mtls/status', routeStart);

    expect(handlerStart).toBeGreaterThanOrEqual(0);
    expect(routeStart).toBeGreaterThan(handlerStart);
    expect(routeEnd).toBeGreaterThan(routeStart);

    const handlerAndRegistration = serverSource.slice(handlerStart, routeEnd);
    expect(handlerAndRegistration).toContain('GOOGLE_PAY_PROCESSOR_NOT_CONNECTED');
    expect(handlerAndRegistration).toContain('res.status(501)');
    expect(handlerAndRegistration).not.toContain('db.execute');
    expect(handlerAndRegistration).not.toContain('recordLedgerEntry');
    expect(handlerAndRegistration).not.toContain('success: true');
  });
});
