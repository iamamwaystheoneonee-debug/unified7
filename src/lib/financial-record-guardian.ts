/**
 * Read-only financial-record guardian.
 *
 * This worker observes the existing ledger through its integrity-report API.
 * It never writes to the ledger, repairs records, changes balances, touches
 * credentials, or initiates financial/provider operations.
 *
 * Scheduling and durable alert delivery are injected by the operations plane.
 * No timer is started merely by importing this module.
 */

export type GuardianSeverity = 'critical' | 'warning';

export interface GuardianFinding {
  severity: GuardianSeverity;
  code: string;
  message: string;
}

export interface GuardianReport {
  worker: 'financial-record-guardian';
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'ERROR';
  checkedAt: string;
  counts: {
    users: number;
    wallets: number;
    transactions: number;
    auditLogs: number;
    yieldDestinations: number;
  };
  findings: GuardianFinding[];
}

export interface LedgerIntegritySource {
  getIntegrityReport(): {
    ok: boolean;
    generatedAt?: string;
    counts: GuardianReport['counts'];
    errors: Array<{ severity?: string; code: string; message: string }>;
    warnings: Array<{ severity?: string; code: string; message: string }>;
  };
}

export interface GuardianOptions {
  /** Append to an isolated operations/alert store, never to the financial ledger. */
  publishAlert?: (report: GuardianReport) => Promise<void> | void;
  /** Optional clock injection for deterministic tests. */
  now?: () => Date;
}

export function createFinancialRecordGuardian(
  ledger: LedgerIntegritySource,
  options: GuardianOptions = {}
) {
  let running = false;

  async function runOnce(): Promise<GuardianReport> {
    if (running) {
      return {
        worker: 'financial-record-guardian',
        status: 'WARNING',
        checkedAt: (options.now?.() ?? new Date()).toISOString(),
        counts: { users: 0, wallets: 0, transactions: 0, auditLogs: 0, yieldDestinations: 0 },
        findings: [{
          severity: 'warning',
          code: 'GUARDIAN_RUN_ALREADY_IN_PROGRESS',
          message: 'A previous integrity check is still running; this overlapping run was skipped.'
        }]
      };
    }

    running = true;
    let report: GuardianReport;
    try {
      const integrity = ledger.getIntegrityReport();
      const findings: GuardianFinding[] = [
        ...integrity.errors.map((item) => ({
          severity: 'critical' as const,
          code: String(item.code || 'LEDGER_INTEGRITY_ERROR'),
          message: String(item.message || 'Ledger integrity check reported an unspecified error.')
        })),
        ...integrity.warnings.map((item) => ({
          severity: 'warning' as const,
          code: String(item.code || 'LEDGER_INTEGRITY_WARNING'),
          message: String(item.message || 'Ledger integrity check reported an unspecified warning.')
        }))
      ];

      report = {
        worker: 'financial-record-guardian',
        status: findings.some((item) => item.severity === 'critical')
          ? 'CRITICAL'
          : findings.length > 0 ? 'WARNING' : 'HEALTHY',
        checkedAt: (options.now?.() ?? new Date()).toISOString(),
        counts: {
          users: Number(integrity.counts?.users || 0),
          wallets: Number(integrity.counts?.wallets || 0),
          transactions: Number(integrity.counts?.transactions || 0),
          auditLogs: Number(integrity.counts?.auditLogs || 0),
          yieldDestinations: Number(integrity.counts?.yieldDestinations || 0)
        },
        findings
      };
    } catch {
      report = {
        worker: 'financial-record-guardian',
        status: 'ERROR',
        checkedAt: (options.now?.() ?? new Date()).toISOString(),
        counts: { users: 0, wallets: 0, transactions: 0, auditLogs: 0, yieldDestinations: 0 },
        findings: [{
          severity: 'critical',
          code: 'GUARDIAN_CHECK_FAILED',
          message: 'The guardian could not complete the ledger integrity check. No repair or mutation was attempted.'
        }]
      };
    } finally {
      running = false;
    }

    if (report.status !== 'HEALTHY' && options.publishAlert) {
      // Alert delivery failure must not change or mask the integrity result.
      try {
        await options.publishAlert(report);
      } catch {
        report.findings.push({
          severity: 'warning',
          code: 'GUARDIAN_ALERT_DELIVERY_FAILED',
          message: 'The integrity result was produced, but the isolated alert sink did not accept it.'
        });
        if (report.status === 'WARNING') report.status = 'WARNING';
      }
    }

    return report;
  }

  return { runOnce };
}
