/**
 * Versioned read-through cache for public league read models.
 *
 * Computed API responses (standings, fixtures, stats, CSV/ICS exports) are
 * cached in plugin KV with a 60-second TTL. A generation counter stored in the
 * same KV is bumped after every state-changing mutation through the mutation
 * lock, so admin/MCP/importer writes immediately invalidate cached read models
 * without requiring cross-collection transactions.
 */

export interface CacheKV {
  getVersioned<T>(key: string): Promise<{ value: T; revision: string } | null>;
  compareAndSet(
    key: string,
    expectedRevision: string | null,
    value: unknown,
  ): Promise<{ applied: boolean; revision?: string }>;
}

interface CacheEntry<T> {
  generation: number;
  expiresAt: number;
  value: T;
}

const GENERATION_KEY = "state:cache:read:generation";
const CACHE_PREFIX = "state:cache:read:";

export async function bumpReadCacheVersion(kv: CacheKV): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const current = await kv.getVersioned<number>(GENERATION_KEY);
    const next = (current?.value ?? 0) + 1;
    const result = await kv.compareAndSet(
      GENERATION_KEY,
      current?.revision ?? null,
      next,
    );
    if (result.applied) {
      return;
    }
  }
}

export async function invalidateReadCache(kv: CacheKV): Promise<void> {
  try {
    await bumpReadCacheVersion(kv);
  } catch {
    // Cache invalidation is best-effort; writes must still succeed.
  }
}

export async function readThroughCache<T>(
  kv: CacheKV | undefined,
  key: string,
  ttlMs: number,
  compute: () => Promise<T>,
  shouldCache: (value: T) => boolean = () => true,
): Promise<T> {
  if (!kv || ttlMs <= 0) {
    return compute();
  }
  let generation = 0;
  let cached: { value: CacheEntry<T>; revision: string } | null = null;
  try {
    generation = (await kv.getVersioned<number>(GENERATION_KEY))?.value ?? 0;
    cached = await kv.getVersioned<CacheEntry<T>>(`${CACHE_PREFIX}${key}`);
    if (
      cached &&
      cached.value.generation === generation &&
      cached.value.expiresAt > Date.now()
    ) {
      return cached.value.value;
    }
  } catch {
    cached = null;
  }

  const value = await compute();
  if (!shouldCache(value)) {
    return value;
  }
  try {
    const entry: CacheEntry<T> = {
      generation,
      expiresAt: Date.now() + ttlMs,
      value,
    };
    await kv.compareAndSet(
      `${CACHE_PREFIX}${key}`,
      cached?.revision ?? null,
      entry,
    );
  } catch {
    // Serving the computed value is more important than populating the cache.
  }
  return value;
}
