interface ClientCacheEntry<T> {
  value: T;
  etag?: string | null;
  savedAt: number;
}

const STORAGE_PREFIX = "ds_cache_v2:";
const MAX_MEMORY_ENTRIES = 120;
const store = new Map<string, ClientCacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function readStorage<T>(key: string): ClientCacheEntry<T> | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as ClientCacheEntry<T>;
    if (!parsed || typeof parsed.savedAt !== "number" || !("value" in parsed)) {
      return undefined;
    }
    store.set(key, parsed);
    return parsed;
  } catch {
    return undefined;
  }
}

function writeStorage<T>(key: string, entry: ClientCacheEntry<T>): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

function readEntry<T>(key: string): ClientCacheEntry<T> | undefined {
  const mem = store.get(key) as ClientCacheEntry<T> | undefined;
  if (mem) return mem;
  return readStorage<T>(key);
}

export function getClientCache<T>(key: string, maxAgeMs = 60_000): T | undefined {
  const entry = readEntry<T>(key);
  if (!entry) return undefined;
  if (Date.now() - entry.savedAt > maxAgeMs) {
    return undefined;
  }
  return entry.value;
}

export function setClientCache<T>(
  key: string,
  value: T,
  etag?: string | null
): T {
  if (store.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  const entry: ClientCacheEntry<T> = {
    value,
    etag: etag ?? null,
    savedAt: Date.now(),
  };
  store.set(key, entry);
  writeStorage(key, entry);
  return value;
}

export function invalidateClientCache(prefix: string): void {
  for (const key of Array.from(store.keys())) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
  if (typeof window !== "undefined") {
    try {
      const fullPrefix = STORAGE_PREFIX + prefix;
      for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
        const storageKey = window.sessionStorage.key(i);
        if (storageKey && storageKey.startsWith(fullPrefix)) {
          window.sessionStorage.removeItem(storageKey);
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
}

export async function fetchJsonCached<T>(
  key: string,
  url: string,
  opts?: { ttlMs?: number; forceRefresh?: boolean }
): Promise<T> {
  const ttlMs = opts?.ttlMs ?? 60_000;
  const forceRefresh = Boolean(opts?.forceRefresh);
  const existing = readEntry<T>(key);

  if (!forceRefresh && existing && Date.now() - existing.savedAt <= ttlMs) {
    return existing.value;
  }

  const active = inFlight.get(key);
  if (active && !forceRefresh) {
    return active as Promise<T>;
  }

  const promise = (async () => {
    const headers: Record<string, string> = {};
    if (!forceRefresh && existing?.etag) {
      headers["If-None-Match"] = existing.etag;
    }

    const res = await fetch(url, {
      cache: "no-store",
      headers,
    });

    if (res.status === 304 && existing) {
      const refreshed: ClientCacheEntry<T> = {
        value: existing.value,
        etag: res.headers.get("etag") ?? existing.etag ?? null,
        savedAt: Date.now(),
      };
      store.set(key, refreshed);
      writeStorage(key, refreshed);
      return refreshed.value;
    }

    const json = await res.json();
    if (!res.ok) {
      throw new Error(
        typeof json?.error === "string" ? json.error : "โหลดข้อมูลไม่สำเร็จ"
      );
    }

    const data = json as T;
    setClientCache(key, data, res.headers.get("etag"));
    return data;
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise;
}
