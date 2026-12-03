import { describe, expect, it, vi } from 'vitest';
import { UNIFIED7_ENGINEERING_WORKERS } from './engineering-worker-catalog';
import { Unified7WorkerCoordinator } from './unified7-worker-coordinator';

describe('UNIFIED7 engineering worker organization', () => {
  it('defines twenty uniquely identified engineering roles', () => {
    expect(UNIFIED7_ENGINEERING_WORKERS).toHaveLength(20);
    expect(new Set(UNIFIED7_ENGINEERING_WORKERS.map(worker => worker.id)).size).toBe(20);
    expect(new Set(UNIFIED7_ENGINEERING_WORKERS.map(worker => worker.queue)).size).toBe(20);
  });

  it('does not start the coordinator implicitly', () => {
    const queue = {} as never;
    const coordinator = new Unified7WorkerCoordinator(queue, { processId: 'test-process' });
    expect(coordinator.getStatus()).toEqual({
      processId: 'test-process',
      started: false,
      registeredWorkerIds: [],
    });
  });

  it('requires a registered catalog worker and explicit handler', () => {
    const queue = {} as never;
    const coordinator = new Unified7WorkerCoordinator(queue, { processId: 'test-process' });
    expect(() => coordinator.registerHandler('not-a-real-worker', async () => undefined))
      .toThrow('UNKNOWN_WORKER_ID');
    expect(() => coordinator.registerHandler('observability', async () => undefined)).not.toThrow();
    expect(() => coordinator.registerHandler('observability', async () => undefined))
      .toThrow('WORKER_HANDLER_ALREADY_REGISTERED');
  });
  it('quarantines a claimed job whose worker identity does not match the handler', async () => {
    const handler = vi.fn(async () => undefined);
    const queueMock = {
      heartbeat: vi.fn(async () => undefined),
      claim: vi.fn(async () => ({
        id: 'job-mismatch',
        workerId: 'asset-indexer',
        queue: 'engineering.observability',
        title: 'mismatched worker job',
        objective: 'must not run',
        risk: 'RESEARCH',
        state: 'LEASED',
        attempts: 1,
        maxAttempts: 3,
        createdAt: 1,
        updatedAt: 1,
        leaseToken: 'lease-token',
      })),
      awaitApproval: vi.fn(async () => undefined),
    };
    const queue = queueMock as never;
    const coordinator = new Unified7WorkerCoordinator(queue, { processId: 'test-process' });
    coordinator.registerHandler('observability', handler);
    coordinator.start();

    await expect(coordinator.runOne('observability', 10)).resolves.toBe(true);
    expect(queueMock.claim).toHaveBeenCalledWith(
      'observability',
      'engineering.observability',
      'test-process',
      60_000,
      10,
    );
    expect(queueMock.awaitApproval).toHaveBeenCalledWith(
      'job-mismatch',
      'test-process',
      'lease-token',
      expect.any(String),
      10,
    );
    expect(handler).not.toHaveBeenCalled();
  });
  it('polls registered handlers only after explicit start and drains on stop', async () => {
    vi.useFakeTimers();
    try {
      const queueMock = {
        heartbeat: vi.fn(async () => undefined),
        claim: vi.fn(async () => null),
      };
      const coordinator = new Unified7WorkerCoordinator(queueMock as never, {
        processId: 'supervisor-test',
        pollIntervalMs: 500,
      });
      coordinator.registerHandler('observability', async () => undefined);
      expect(queueMock.claim).not.toHaveBeenCalled();

      coordinator.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(queueMock.claim).toHaveBeenCalledWith(
        'observability',
        'engineering.observability',
        'supervisor-test',
        60_000,
        expect.any(Number),
      );

      await coordinator.stop();
      expect(coordinator.getStatus().started).toBe(false);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(queueMock.claim).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });


});
