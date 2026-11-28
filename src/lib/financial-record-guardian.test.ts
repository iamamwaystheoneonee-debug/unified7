import { describe, expect, it, vi } from 'vitest';
import { createFinancialRecordGuardian } from './financial-record-guardian';

const counts = { users: 2, wallets: 3, transactions: 4, auditLogs: 5, yieldDestinations: 1 };
const healthy = () => ({ ok: true, counts, errors: [], warnings: [] });

describe('financial record guardian', () => {
  it('reports a healthy ledger without invoking any mutation API', async () => {
    const getIntegrityReport = vi.fn(healthy);
    const publishAlert = vi.fn();
    const guardian = createFinancialRecordGuardian({ getIntegrityReport }, { publishAlert });

    const result = await guardian.runOnce();

    expect(result.status).toBe('HEALTHY');
    expect(result.counts).toEqual(counts);
    expect(result.findings).toEqual([]);
    expect(getIntegrityReport).toHaveBeenCalledTimes(1);
    expect(publishAlert).not.toHaveBeenCalled();
  });

  it('fails closed when ok=false has no error entries (prevents a false healthy result)', async () => {
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({ ...healthy(), ok: false })
    });
    const result = await guardian.runOnce();

    expect(result.status).toBe('CRITICAL');
    expect(result.findings.map((finding) => finding.code)).toContain('LEDGER_INTEGRITY_FALSE_NEGATIVE');
  });

  it('treats ok=true with errors as a critical contradictory report', async () => {
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({
        ...healthy(),
        errors: [{ code: 'TX_ID_DUPLICATE', message: 'Duplicate transaction id.' }]
      })
    });
    const result = await guardian.runOnce();

    expect(result.status).toBe('CRITICAL');
    expect(result.findings.map((finding) => finding.code)).toContain('LEDGER_INTEGRITY_CONTRADICTION');
  });

  it('rejects malformed or unsafe counts instead of silently coercing them to zero', async () => {
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({
        ...healthy(),
        counts: { ...counts, wallets: -1 }
      })
    });
    const result = await guardian.runOnce();

    expect(result.status).toBe('ERROR');
    expect(result.findings[0].code).toBe('GUARDIAN_CHECK_FAILED');
  });

  it('redacts raw ledger messages from alert output', async () => {
    const publishAlert = vi.fn();
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({
        ...healthy(),
        ok: false,
        errors: [{ code: 'TX_ID_DUPLICATE', message: 'Private account identifier 12345.' }]
      })
    }, { publishAlert });
    const result = await guardian.runOnce();

    expect(JSON.stringify(result)).not.toContain('12345');
    expect(publishAlert).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(publishAlert.mock.calls[0][0])).not.toContain('12345');
  });

  it('uses the ledger report timestamp when it is valid', async () => {
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport: () => ({
        ...healthy(),
        generatedAt: '2026-11-28T19:00:00.000Z'
      })
    });
    const result = await guardian.runOnce();

    expect(result.checkedAt).toBe('2026-11-28T19:00:00.000Z');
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
    expect(publishAlert).toHaveBeenCalledWith(expect.objectContaining({ status: 'CRITICAL' }));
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
    expect(publishAlert).toHaveBeenCalledTimes(1);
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

  it('holds its in-process lease through alert delivery to prevent overlapping runs', async () => {
    let releaseAlert!: () => void;
    const alertGate = new Promise<void>((resolve) => { releaseAlert = resolve; });
    const getIntegrityReport = vi.fn(() => ({
      ...healthy(),
      ok: false,
      errors: [{ code: 'TEST_FINDING', message: 'Test finding.' }]
    }));
    const guardian = createFinancialRecordGuardian({
      getIntegrityReport
    }, { publishAlert: async () => { await alertGate; } });

    const firstRun = guardian.runOnce();
    await Promise.resolve();
    const overlapping = await guardian.runOnce();

    expect(overlapping.findings[0].code).toBe('GUARDIAN_RUN_ALREADY_IN_PROGRESS');
    expect(getIntegrityReport).toHaveBeenCalledTimes(1);

    releaseAlert();
    await firstRun;
  });
});
