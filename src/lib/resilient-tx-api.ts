import { Router, Request, Response } from 'express';
import { parseEther, type Hex } from 'viem';
import { executeUnifiedTransactionWithAudit } from './viem-resilient-provider.js';
import { TransactionalLedgerEngine } from './transactional-ledger.js';
import crypto from 'crypto';
import { rejectUnreconciledLiveExecution } from '../../api/live-execution-gate.js';

export const resilientTxRouter = Router();

export interface QueuedTransactionTask {
  id: string;
  recipient: Hex;
  valueEth: string;
  data?: Hex;
  chainId: number;
  expectedEvents?: string[];
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'REJECTED';
  txHash?: string;
  blockNumber?: string;
  gasSpentEth?: string;
  errorMessage?: string;
  reconciled?: boolean;
  createdAt: number;
  updatedAt: number;
  attempts: number;
}

// In-Memory & Persistent Queue store
class TransactionQueueManager {
  private queue: Map<string, QueuedTransactionTask> = new Map();
  private isWorkerRunning: boolean = false;
  private workerInterval: NodeJS.Timeout | null = null;

  public enqueue(task: Omit<QueuedTransactionTask, 'id' | 'status' | 'createdAt' | 'updatedAt' | 'attempts'>): QueuedTransactionTask {
    const id = `txq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const newTask: QueuedTransactionTask = {
      ...task,
      id,
      status: 'QUEUED',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      attempts: 0
    };
    this.queue.set(id, newTask);
    return newTask;
  }

  public getTask(id: string): QueuedTransactionTask | undefined {
    return this.queue.get(id);
  }

  public listTasks(limit = 50): QueuedTransactionTask[] {
    return Array.from(this.queue.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  public getNextPending(): QueuedTransactionTask | undefined {
    for (const task of this.queue.values()) {
      if (task.status === 'QUEUED' && task.attempts < 3) {
        return task;
      }
    }
    return undefined;
  }

  public updateTask(id: string, updates: Partial<QueuedTransactionTask>) {
    const task = this.queue.get(id);
    if (task) {
      Object.assign(task, { ...updates, updatedAt: Date.now() });
      this.queue.set(id, task);
    }
  }

  /**
   * Process a single queued item with the 3-phase engine
   */
  public async processTask(taskId: string, privateKey: Hex): Promise<QueuedTransactionTask> {
    const task = this.queue.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);

    task.status = 'PROCESSING';
    task.attempts += 1;
    task.updatedAt = Date.now();

    try {
      const valueInWei = parseEther(task.valueEth);
      const { receipt, audit } = await executeUnifiedTransactionWithAudit({
        privateKey,
        to: task.recipient,
        valueInWei,
        data: task.data,
        chainId: task.chainId,
        expectedEvents: task.expectedEvents
      });

      task.status = audit.reconciled ? 'COMPLETED' : 'FAILED';
      task.txHash = receipt.transactionHash;
      task.blockNumber = receipt.blockNumber.toString();
      task.gasSpentEth = audit.gasSpentEth;
      task.reconciled = audit.reconciled;
      task.errorMessage = audit.mismatchReason;
      task.updatedAt = Date.now();

      // Record into immutable transactional ledger
      try {
        await TransactionalLedgerEngine.init();
        await TransactionalLedgerEngine.recordTransaction({
          id: `ledger_${task.id}`,
          tx_id: receipt.transactionHash,
          amount: parseFloat(task.valueEth),
          currency: 'ETH',
          status: audit.reconciled ? 'SETTLED' : 'REJECTED',
          created_at: new Date().toISOString(),
          payload: {
            blockNumber: receipt.blockNumber.toString(),
            gasSpentEth: audit.gasSpentEth,
            recipient: task.recipient,
            chainId: task.chainId,
            reconciled: audit.reconciled
          }
        });
      } catch (ledgerErr) {
        console.warn('[QueueManager] Note: Ledger entry recording passed with warning:', ledgerErr);
      }

      return task;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      task.status = 'FAILED';
      task.errorMessage = msg;
      task.updatedAt = Date.now();
      return task;
    }
  }

  /**
   * Autonomous Background Worker Loop
   */
  public startAutonomousWorker(privateKey: Hex, pollIntervalMs = 5000) {
    if (this.isWorkerRunning) return;
    this.isWorkerRunning = true;
    console.log(`[🤖] Autonomous Transaction Queue Worker started (polling every ${pollIntervalMs}ms)...`);

    this.workerInterval = setInterval(async () => {
      const task = this.getNextPending();
      if (!task) return;

      console.log(`[🤖 Worker] Executing task ${task.id} (Attempt ${task.attempts + 1})...`);
      await this.processTask(task.id, privateKey);
    }, pollIntervalMs);
  }

  public stopAutonomousWorker() {
    if (this.workerInterval) {
      clearInterval(this.workerInterval);
      this.workerInterval = null;
    }
    this.isWorkerRunning = false;
    console.log('[🤖 Worker] Autonomous Queue Worker stopped.');
  }

  public isRunning(): boolean {
    return this.isWorkerRunning;
  }
}

export const transactionQueue = new TransactionQueueManager();

// ==========================================
// REST API ROUTE DEFINITIONS
// ==========================================

/**
 * POST /api/v1/transactions/execute
 * Synchronously or asynchronously triggers a resilient multi-node transaction through the 3-phase pipeline.
 */
resilientTxRouter.post('/api/v1/transactions/execute', rejectUnreconciledLiveExecution('server_wallet_send'));

/**
 * GET /api/v1/transactions/queue
 * Inspect all tasks in the queue or get a specific task by ID
 */
resilientTxRouter.get('/api/v1/transactions/queue', (req: Request, res: Response): void => {
  const taskId = req.query.id as string;
  if (taskId) {
    const task = transactionQueue.getTask(taskId);
    if (!task) {
      res.status(404).json({ error: `Task ${taskId} not found.` });
      return;
    }
    res.status(200).json({ task });
    return;
  }

  const tasks = transactionQueue.listTasks(100);
  res.status(200).json({
    total: tasks.length,
    workerActive: transactionQueue.isRunning(),
    tasks
  });
});

/**
 * POST /api/v1/transactions/worker/start
 * Starts or controls the background autonomous task processor
 */
resilientTxRouter.post('/api/v1/transactions/worker/start', rejectUnreconciledLiveExecution('server_wallet_send'));

/**
 * POST /api/v1/transactions/worker/stop
 * Halts the background worker
 */
resilientTxRouter.post('/api/v1/transactions/worker/stop', (req: Request, res: Response): void => {
  transactionQueue.stopAutonomousWorker();
  res.status(200).json({
    success: true,
    message: 'Autonomous background queue worker stopped.'
  });
});
