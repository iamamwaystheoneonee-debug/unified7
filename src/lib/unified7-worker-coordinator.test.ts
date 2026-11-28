import { describe, expect, it } from 'vitest';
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
});
