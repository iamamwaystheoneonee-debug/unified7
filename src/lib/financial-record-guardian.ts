/**
 * Read-only financial-record guardian.
 *
 * Observes the existing ledger through its integrity-report API only.
 * It never writes to the ledger, repairs records, changes balances,
 * touches credentials, or initiates financial/provider operations.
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

const emptyCounts = (): GuardianReport['counts'] => ({
  users: 0, wallets: 0, transactions: 0, auditLogs: 0, yieldDestinations: 0
});

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validTimestamp(value?: string): string | undefined {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}

export function createFinancialRecordGuardian(
  ledger: LedgerIntegritySource,
  options: GuardianOptions = {}
) {
  // Keep the lease until alert delivery finishes, so slow sinks cannot overlap checks.
  let running = false;

  async function runOnce(): Promise<GuardianReport> {
    const now = () => (options.now?.() ?? new Date()).toISOString();
    if (running) {
      return {
        worker: 'financial-record-guardian',
        status: 'WARNING',
        checkedAt: now(),
        counts: emptyCounts(),
        findings: [{
          severity: 'warning',
          code: 'GUARDIAN_RUN_ALREADY_IN_PROGRESS',
          message: 'A previous integrity check or alert delivery is still running; this overlapping run was skipped.'
        }]
      };
    }

    running = true;
    try {
      let report: GuardianReport;
      try {
        const integrity = ledger.getIntegrityReport();
        const counts = integrity?.counts;
        const countKeys: Array<keyof GuardianReport['counts']> = [
          'users', 'wallets', 'transactions', 'auditLogs', 'yieldDestinations'
        ];
        const countsValid = counts && countKeys.every((key) => isCount(counts[key]));
        const arraysValid = Array.isArray(integrity?.errors) && Array.isArray(integrity?.warnings);

        if (typeof integrity?.ok !== 'boolean' || !countsValid || !arraysValid) {
          throw new Error('Malformed ledger integrity report');
        }

        const findings: GuardianFinding[] = [
          ...integrity.errors.map((item) => ({
            severity: 'critical' as const,
            code: String(item?.code || 'LEDGER_INTEGRITY_ERROR'),
            // Do not echo raw ledger messages; they may contain identifiers or financial data.
            message: 'The ledger integrity checker reported an error. Review the protected source report.'
          })),
          ...integrity.warnings.map((item) => ({
            severity: 'warning' as const,
            code: String(item?.code || 'LEDGER_INTEGRITY_WARNING'),
            message: 'The ledger integrity checker reported a warning. Review the protected source report.'
          }))
        ];

        if (!integrity.ok && integrity.errors.length === 0) {
          findings.push({
            severity: 'critical',
            code: 'LEDGER_INTEGRITY_FALSE_NEGATIVE',
            message: 'The ledger integrity checker returned ok=false without an error finding.'
          });
        }
        if (integrity.ok && integrity.errors.length > 0) {
          findings.push({
            severity: 'critical',
            code: 'LEDGER_INTEGRITY_CONTRADICTION',
            message: 'The ledger integrity checker returned ok=true while also reporting errors.'
          });
        }

        report = {
          worker: 'financial-record-guardian',
          status: findings.some((item) => item.severity === 'critical')
            ? 'CRITICAL'
            : findings.length > 0 ? 'WARNING' : 'HEALTHY',
          checkedAt: validTimestamp(integrity.generatedAt) ?? now(),
          counts: {
            users: counts.users,
            wallets: counts.wallets,
            transactions: counts.transactions,
            auditLogs: counts.auditLogs,
            yieldDestinations: counts.yieldDestinations
          },
          findings
        };
      } catch {
        report = {
          worker: 'financial-record-guardian',
          status: 'ERROR',
          checkedAt: now(),
          counts: emptyCounts(),
          findings: [{
            severity: 'critical',
            code: 'GUARDIAN_CHECK_FAILED',
            message: 'The guardian could not validate the ledger integrity report. No repair or mutation was attempted.'
          }]
        };
      }

      if (report.status !== 'HEALTHY' && options.publishAlert) {
        try {
          // Give the sink a detached copy so it cannot mutate the returned integrity report.
          await options.publishAlert({
            ...report,
            counts: { ...report.counts },
            findings: report.findings.map((finding) => ({ ...finding }))
          });
        } catch {
          report.findings.push({
            severity: 'warning',
            code: 'GUARDIAN_ALERT_DELIVERY_FAILED',
            message: 'The integrity result was produced, but the isolated alert sink did not accept it.'
          });
        }
      }

      return report;
    } finally {
      running = false;
    }
  }

  return { runOnce };
}
