/**
 * Opt-in worker coordinator.
 *
 * This is a scheduling primitive, not an autonomous code-execution agent.
 * Only explicitly registered handlers run. No shell, eval, dynamic imports,
 * repository writes, provider calls, or financial operations are provided.
 */
import { randomUUID } from 'node:crypto';
import { UNIFIED7_ENGINEERING_WORKERS } from './engineering-worker-catalog.js';
import { decideWorkerTaskPolicy, type WorkerTaskRisk } from './worker-control-plane-contract.js';
import { SqliteWorkerQueue, type QueueJob } from './sqlite-worker-queue.js';

export type WorkerHandler = (job: Readonly<QueueJob>) => Promise<void>;
export interface WorkerRuntimeOptions {
  processId?: string;
  leaseMs?: number;
  heartbeatIntervalMs?: number;
  maxConcurrentPerWorker?: number;
}

export class Unified7WorkerCoordinator {
  private readonly processId: string;
  private readonly handlers = new Map<string, WorkerHandler>();
  private stopped = true;

  constructor(
    private readonly queue: SqliteWorkerQueue,
    private readonly options: WorkerRuntimeOptions = {},
  ) {
    this.processId = options.processId ?? randomUUID();
  }

  registerHandler(workerId: string, handler: WorkerHandler): void {
    const worker = UNIFIED7_ENGINEERING_WORKERS.find(item => item.id === workerId);
    if (!worker) throw new Error('UNKNOWN_WORKER_ID');
    if (this.handlers.has(workerId)) throw new Error('WORKER_HANDLER_ALREADY_REGISTERED');
    this.handlers.set(workerId, handler);
  }

  async runOne(workerId: string, now = Date.now()): Promise<boolean> {
    if (this.stopped) throw new Error('WORKER_COORDINATOR_NOT_STARTED');
    const worker = UNIFIED7_ENGINEERING_WORKERS.find(item => item.id === workerId);
    const handler = this.handlers.get(workerId);
    if (!worker || !handler) throw new Error('WORKER_HANDLER_NOT_REGISTERED');

    await this.queue.heartbeat(workerId, this.processId, 'POLLING', now);
    const job = await this.queue.claim(
      worker.id,
      worker.queue,
      this.processId,
      this.options.leaseMs ?? 60_000,
      now,
    );
    if (!job) return false;
    // Defense in depth: never dispatch a row to a handler unless both its
    // registered worker identity and queue match the catalog entry.
    if (job.workerId !== worker.id || job.queue !== worker.queue) {
      await this.queue.awaitApproval(job.id, this.processId, job.leaseToken ?? '', randomUUID(), now);
      await this.queue.heartbeat(workerId, this.processId, 'BLOCKED_WORKER_IDENTITY_MISMATCH', now, job.id);
      return true;
    }

    const knownRisks = new Set<WorkerTaskRisk>(['RESEARCH', 'NON_PRODUCTION_BUILD', 'PRODUCTION_CHANGE', 'FINANCIAL_WRITE', 'WALLET_SIGNING', 'SECRET_CHANGE', 'IDENTITY_OR_KYC_CHANGE', 'DESTRUCTIVE_DATA_CHANGE', 'PAID_INFRASTRUCTURE']);
    if (!knownRisks.has(job.risk as WorkerTaskRisk)) {
      await this.queue.awaitApproval(job.id, this.processId, job.leaseToken ?? '', randomUUID(), now);
      await this.queue.heartbeat(workerId, this.processId, 'BLOCKED_UNKNOWN_RISK', now, job.id);
      return true;
    }
    const decision = decideWorkerTaskPolicy(worker.autonomy, job.risk as WorkerTaskRisk, false);
    if (!decision.allowed) {
      await this.queue.awaitApproval(job.id, this.processId, job.leaseToken ?? '', randomUUID(), now);
      await this.queue.heartbeat(workerId, this.processId, 'BLOCKED_BY_POLICY', now, job.id);
      return true;
    }

    await this.queue.markRunning(job.id, this.processId, job.leaseToken ?? '', now);
    await this.queue.heartbeat(workerId, this.processId, 'EXECUTING', now, job.id);
    try {
      await handler(job);
      await this.queue.complete(job.id, this.processId, job.leaseToken ?? '', Date.now());
      await this.queue.heartbeat(workerId, this.processId, 'IDLE', Date.now());
    } catch {
      await this.queue.fail(job.id, this.processId, job.leaseToken ?? '', 'HANDLER_EXECUTION_FAILED', Date.now());
      await this.queue.heartbeat(workerId, this.processId, 'ERROR', Date.now());
      throw new Error('WORKER_HANDLER_EXECUTION_FAILED');
    }
    return true;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
  }

  stop(): void {
    this.stopped = true;
  }

  getStatus(): { processId: string; started: boolean; registeredWorkerIds: string[] } {
    return {
      processId: this.processId,
      started: !this.stopped,
      registeredWorkerIds: [...this.handlers.keys()],
    };
  }
}
