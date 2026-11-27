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

  it('keeps the registered processor fail-closed until a verified adapter exists', () => {
    const routeStart = serverSource.indexOf("app.post(['/api/sovereign/googlepay/process'");
    expect(routeStart).toBeGreaterThanOrEqual(0);

    const routeEnd = serverSource.indexOf('\n  // GET /api/wise/mtls/status', routeStart);
    expect(routeEnd).toBeGreaterThan(routeStart);

    const route = serverSource.slice(routeStart, routeEnd);
    expect(route).toContain('GOOGLE_PAY_PROCESSOR_NOT_CONNECTED');
    expect(route).toContain('res.status(501)');
    expect(route).not.toContain('db.execute');
    expect(route).not.toContain('recordLedgerEntry');
    expect(route).not.toContain('success: true');
  });
});
