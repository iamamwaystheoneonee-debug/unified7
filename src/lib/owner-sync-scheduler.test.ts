import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startOwnerSync } from './owner-sync-scheduler';

describe('owner sync scheduler', () => {
  let sync: ReturnType<typeof startOwnerSync>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    vi.spyOn(Math, 'random').mockReturnValue(0.8);
  });

  afterEach(() => {
    sync?.stop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('refreshes immediately, every five minutes and after provider changes', async () => {
    const run = vi.fn(async () => {});
    sync = startOwnerSync(run);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(299_999);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    for (const event of ['online', 'u7:connection-changed', 'u7:configuration-changed']) {
      window.dispatchEvent(new Event(event));
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(run).toHaveBeenCalledTimes(5);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('deduplicates overlapping reads and coalesces settings changes', async () => {
    let release!: () => void;
    const run = vi.fn(() => new Promise<void>(resolve => { release = resolve; }));
    sync = startOwnerSync(run);
    sync.request();
    sync.request();
    window.dispatchEvent(new Event('u7:configuration-changed'));
    window.dispatchEvent(new Event('u7:connection-changed'));
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('backs off with jitter and returns to normal cadence on success', async () => {
    const run = vi.fn(async () => {}).mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new Error());
    sync = startOwnerSync(run);
    await vi.advanceTimersByTimeAsync(4749);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9500);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(run).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('aborts hung reads, ignores late resolution and cleans up on logout', async () => {
    let release!: () => void;
    const run = vi.fn((_signal: AbortSignal) => new Promise<void>(resolve => { release = resolve; }));
    sync = startOwnerSync(run);
    const late = release;
    await vi.advanceTimersByTimeAsync(64_750);
    expect(run.mock.calls[0][0].aborted).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    late();
    await vi.advanceTimersByTimeAsync(1);
    sync.request();
    expect(run).toHaveBeenCalledTimes(2);
    sync.stop();
    expect(run.mock.calls[1][0].aborted).toBe(true);
    release();
    window.dispatchEvent(new Event('online'));
    sync.request();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
