interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const globalForCache = globalThis as typeof globalThis & {
  __dailysaleServerCache?: Map<string, CacheEntry<unknown>>;
};

function getStore(): Map<string, CacheEntry<unknown>> {
  if (!globalForCache.__dailysaleServerCache) {
    globalForCache.__dailysaleServerCache = new Map();
  }
  return globalForCache.__dailysaleServerCache;
}

export const CACHE_TTL = {
  USER_MS: 120_000,
  META_MS: 300_000,
  DATA_MS: 60_000,
  HISTORICAL_DATA_MS: 600_000,
} as const;

export const CACHE_KEYS = {
  user: (id: string) => `user:${id}`,
  userNames: "users:names",
  fcExists: "users:fc_exists",
  branchesActive: "branches:active",
  rowsAll: "rows:all",
  daily: (date: string, scope: string) => `daily:${date}:${scope}`,
  sheet: (date: string) => `sheet:${date}`,
  charts: (endDate: string, days: number) => `charts:${endDate}:${days}`,
} as const;

export function getCached<T>(key: string): T | undefined {
  const store = getStore();
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs: number): T {
  const store = getStore();
  if (store.size > 500) {
    const now = Date.now();
    for (const [k, v] of store.entries()) {
      if (now > v.expiresAt) store.delete(k);
    }
  }
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
  return value;
}

export function invalidateKeys(...keys: string[]): void {
  const store = getStore();
  for (const key of keys) {
    store.delete(key);
  }
}

export function invalidatePrefix(prefix: string): void {
  const store = getStore();
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

export function invalidateSalesDataCaches(date?: string): void {
  if (date) {
    invalidatePrefix(`daily:${date}:`);
    invalidateKeys(CACHE_KEYS.sheet(date));
  } else {
    invalidatePrefix("daily:");
    invalidatePrefix("sheet:");
  }
  invalidatePrefix("charts:");
}

export function invalidateUserCaches(userId?: string): void {
  if (userId) {
    invalidateKeys(CACHE_KEYS.user(userId));
  }
  invalidateKeys(CACHE_KEYS.userNames, CACHE_KEYS.fcExists);
}

export function invalidateBranchCaches(): void {
  invalidateKeys(CACHE_KEYS.branchesActive);
  invalidateSalesDataCaches();
}

export function invalidateRowCaches(): void {
  invalidateKeys(CACHE_KEYS.rowsAll);
  invalidateSalesDataCaches();
}

export function clearAllCache(): void {
  getStore().clear();
}
