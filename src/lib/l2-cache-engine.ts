/**
 * In-Memory L2 Response Caching Engine
 * Delivers sub-5ms ultra-fast lookup times for portfolio valuations, token prices, and wallet balances.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class SovereignL2CacheEngine {
  private cache = new Map<string, CacheEntry<any>>();

  get<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = 60000): void {
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttlMs
    });
  }

  invalidate(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  getStats() {
    return {
      totalEntries: this.cache.size,
      status: 'ACTIVE_L2_IN_MEMORY'
    };
  }
}

export const l2Cache = new SovereignL2CacheEngine();
