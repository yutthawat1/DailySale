interface ClientCacheEntry<T> {
  value: T;
  savedAt: number;
}

const store = new Map<string, ClientCacheEntry<unknown>>();

export function getClientCache<T>(key: string, maxAgeMs = 60_000): T | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.savedAt > maxAgeMs) {
    store.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function setClientCache<T>(key: string, value: T): T {
  if (store.size > 120) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  store.set(key, {
    value,
    savedAt: Date.now(),
  });
  return value;
}

export function invalidateClientCache(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
