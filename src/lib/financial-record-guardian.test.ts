import { describe, expect, it, vi } from 'vitest';
import { createFinancialRecordGuardian } from './financial-record-guardian';

const counts = { users: 2, wallets: 3, transactions: 4, auditLogs: 5, yieldDestinations: 1 };

describe('financial record guardian', () => {
  it('reports a healthy ledger without invoking any mutation API', async () => {
    const getIntegrityReport = vi.fn(() => ({
      ok: true,
      counts,
      errors: [],
      warnings: []
    }));
    const publishAlert = vi.fn();
    const guardian = createFinancialRecordGuardian({ getIntegrityReport }, { publishAlert });

    const result = await guardian.runOnce();

    expect(result.status).toBe('HEALTHY');
    expect(result.counts).toEqual(counts);
    expect(result.findings).toEqual([]);
    expect(getIntegrityReport).toHaveBeenCalledTimes(1);
    expect(publishAlert).not.toHaveBeenCalled();
  });

  it('raises critical findings and sends them only to the injected operations alert sink', async () => {
    const publishAlert = vi.fn();
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({
        ok: false,
        counts,
        errors: [{ code: 'TX_ID_DUPLICATE', message: 'Duplicate transaction id detected.' }],
        warnings: [{ code: 'TX_ORPHAN_USER', message: 'Transaction references a missing user.' }]
      })
    }, { publishAlert, now: () => new Date('2026-11-28T19:00:00.000Z') });

    const result = await guardian.runOnce();

    expect(result.status).toBe('CRITICAL');
    expect(result.findings.map((finding) => finding.code)).toEqual(['TX_ID_DUPLICATE', 'TX_ORPHAN_USER']);
    expect(publishAlert).toHaveBeenCalledWith(result);
  });

  it('fails closed when the ledger integrity source throws and does not attempt repair', async () => {
    const publishAlert = vi.fn();
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => { throw new Error('private database detail'); }
    }, { publishAlert });

    const result = await guardian.runOnce();

    expect(result.status).toBe('ERROR');
    expect(result.findings[0].code).toBe('GUARDIAN_CHECK_FAILED');
    expect(result.findings[0].message).not.toContain('private database detail');
    expect(publishAlert).toHaveBeenCalledWith(result);
  });

  it('does not let alert-sink failure hide the integrity finding', async () => {
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({
        ok: false,
        counts,
        errors: [{ code: 'WALLET_BALANCE_INVALID', message: 'Invalid wallet balance.' }],
        warnings: []
      })
    }, { publishAlert: async () => { throw new Error('sink unavailable'); } });

    const result = await guardian.runOnce();

    expect(result.status).toBe('CRITICAL');
    expect(result.findings.map((finding) => finding.code)).toContain('WALLET_BALANCE_INVALID');
    expect(result.findings.map((finding) => finding.code)).toContain('GUARDIAN_ALERT_DELIVERY_FAILED');
  });
});
