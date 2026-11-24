/**
 * Process-local rate limiting middleware.
 *
 * This module is deliberately described as process-local: it is not a
 * distributed store. Production multi-instance deployments must use a shared
 * atomic limiter (for example Redis) before relying on cross-instance limits.
 */
export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  keyGenerator: (req: any) => string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}

interface RateLimitEntry {
  count: number;
  resetTime: number;
  requests: Array<{ timestamp: number; statusCode?: number }>;
}

class RateLimiter {
  private store = new Map<string, RateLimitEntry>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(private config: RateLimitConfig) {
    this.cleanupInterval = setInterval(() => this.cleanup(), 60000);
    this.cleanupInterval.unref?.();
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now >= entry.resetTime) this.store.delete(key);
    }
  }

  private getOrCreateEntry(key: string): RateLimitEntry {
    const now = Date.now();
    let entry = this.store.get(key);
    if (!entry || now >= entry.resetTime) {
      entry = { count: 0, resetTime: now + this.config.windowMs, requests: [] };
      this.store.set(key, entry);
    }
    return entry;
  }

  isLimited(req: any): boolean {
    const key = this.config.keyGenerator(req);
    const entry = this.getOrCreateEntry(key);
    if (entry.count >= this.config.maxRequests) return true;
    entry.count += 1;
    entry.requests.push({ timestamp: Date.now() });
    return false;
  }

  recordRequest(req: any, statusCode: number = 200): void {
    const key = this.config.keyGenerator(req);
    const entry = this.store.get(key);
    if (!entry) return;
    const shouldSkip =
      (this.config.skipSuccessfulRequests && statusCode < 400) ||
      (this.config.skipFailedRequests && statusCode >= 400);
    const latest = entry.requests[entry.requests.length - 1];
    if (shouldSkip && latest) {
      entry.requests.pop();
      entry.count = Math.max(0, entry.count - 1);
      return;
    }
    if (latest) latest.statusCode = statusCode;
  }

  getStatus(req: any): { count: number; limit: number; remaining: number; resetTime: number } {
    const entry = this.getOrCreateEntry(this.config.keyGenerator(req));
    return {
      count: entry.count,
      limit: this.config.maxRequests,
      remaining: Math.max(0, this.config.maxRequests - entry.count),
      resetTime: entry.resetTime
    };
  }

  reset(req: any): void {
    this.store.delete(this.config.keyGenerator(req));
  }

  destroy(): void {
    if (this.cleanupInterval) clearInterval(this.cleanupInterval);
    this.cleanupInterval = null;
    this.store.clear();
  }
}

export function createRateLimiter(config: RateLimitConfig) {
  const limiter = new RateLimiter(config);
  return (req: any, res: any, next: any) => {
    const status = limiter.getStatus(req);
    res.setHeader?.('RateLimit-Limit', String(status.limit));
    res.setHeader?.('RateLimit-Remaining', String(status.remaining));
    res.setHeader?.('RateLimit-Reset', String(Math.ceil(status.resetTime / 1000)));

    if (limiter.isLimited(req)) {
      const latestStatus = limiter.getStatus(req);
      res.setHeader?.('Retry-After', String(Math.max(1, Math.ceil((latestStatus.resetTime - Date.now()) / 1000))));
      return res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again later.'
      });
    }

    res.once?.('finish', () => limiter.recordRequest(req, res.statusCode));
    return next();
  };
}

export const PerUserWithdrawalLimiter = (maxWithdrawalsPerHour: number = 20) =>
  createRateLimiter({
    windowMs: 60 * 60 * 1000,
    maxRequests: maxWithdrawalsPerHour,
    keyGenerator: (req: any) => `withdrawal:${req.user?.id || req.ip || 'unknown'}`
  });

export const PerUserTradeLimiter = (maxTradesPerHour: number = 120) =>
  createRateLimiter({
    windowMs: 60 * 60 * 1000,
    maxRequests: maxTradesPerHour,
    keyGenerator: (req: any) => `trade:${req.user?.id || req.ip || 'unknown'}`
  });

export const PerIpLoginLimiter = (maxAttemptsPerHour: number = 10) =>
  createRateLimiter({
    windowMs: 60 * 60 * 1000,
    maxRequests: maxAttemptsPerHour,
    keyGenerator: (req: any) => `login:${req.ip || 'unknown'}`
  });

export const PerUserApiCallLimiter = (maxCallsPerMinute: number = 600) =>
  createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: maxCallsPerMinute,
    keyGenerator: (req: any) => `api:${req.user?.id || req.ip || 'unknown'}`
  });

export const PerIpGeneralLimiter = (maxRequestsPerMinute: number = 300) =>
  createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: maxRequestsPerMinute,
    keyGenerator: (req: any) => `general:${req.ip || 'unknown'}`
  });

export default RateLimiter;
