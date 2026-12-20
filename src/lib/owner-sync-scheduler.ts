const REFRESH_MS = 5 * 60_000;
const TIMEOUT_MS = 60_000;
const triggers = ['online', 'u7:configuration-changed', 'u7:connection-changed'] as const;

/**
 * Start after authentication and stop on logout or account change.
 * Dispatch u7:configuration-changed or u7:connection-changed on window after
 * saving settings or connecting/disconnecting a provider. No payload is needed.
 * run must honor the signal, discard late results and reject on retryable errors.
 */
export function startOwnerSync(run: (signal: AbortSignal) => Promise<void>): {
  request: () => void;
  stop: () => void;
} {
  let stopped = false;
  let active: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryMs = 5_000;
  let changed = false;

  function request() {
    if (stopped || active) return;
    clearTimeout(timer);
    const controller = new AbortController();
    active = controller;

    function finish(success: boolean) {
      // An expired request can settle after its replacement has started.
      if (stopped || active !== controller) return;
      clearTimeout(timer);
      active = undefined;
      const delay = success ? REFRESH_MS : Math.round(retryMs * (0.75 + Math.random() * 0.25));
      retryMs = success ? 5_000 : Math.min(REFRESH_MS, retryMs * 2);
      timer = setTimeout(request, changed ? 0 : delay);
      changed = false;
    }

    timer = setTimeout(() => {
      controller.abort();
      finish(false);
    }, TIMEOUT_MS);
    try {
      void run(controller.signal).then(() => finish(true), () => finish(false));
    } catch {
      finish(false);
    }
  }

  function onChange() {
    // Coalesce changes during a read into one fresh read of the new settings.
    if (active) changed = true;
    else request();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    for (const event of triggers) window.removeEventListener(event, onChange);
    active?.abort();
    active = undefined;
  }

  for (const event of triggers) window.addEventListener(event, onChange);
  request();
  return { request, stop };
}
