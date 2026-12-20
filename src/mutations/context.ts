import type { LeagueStorage } from "../storage/league-storage";
import { invalidateReadCache } from "../lib/read-cache";
import { MutationError } from "./errors";

export interface ConditionalWriteResult {
  applied: boolean;
  revision?: string;
}

export interface MutationKV {
  getVersioned<T>(key: string): Promise<{ value: T; revision: string } | null>;
  compareAndSet(
    key: string,
    expectedRevision: string | null,
    value: unknown,
  ): Promise<ConditionalWriteResult>;
  compareAndDelete?(
    key: string,
    expectedRevision: string,
  ): Promise<{ applied: boolean }>;
}

export interface MutationContext {
  storage: LeagueStorage;
  kv: MutationKV;
  /** Override the clock for deterministic tests. */
  now?: () => string;
}

export function nowIso(ctx: MutationContext): string {
  return (ctx.now ?? (() => new Date().toISOString()))();
}

interface MutationLockRecord {
  owner: string;
  expiresAt: number;
}

const MUTATION_LOCK_KEY = "state:lock:mutation";
const MUTATION_LOCK_LEASE_MS = 15_000;
const MUTATION_LOCK_WAIT_MS = 5_000;
const MUTATION_LOCK_RETRY_MS = 10;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Serialize state-changing league operations across requests and isolates.
 *
 * EmDash plugin storage has no multi-document transactions, while operations
 * such as cascading deletes, season current-flag changes, and roster/score
 * updates touch several documents. A lease lock in KV ensures those
 * read-modify-write sequences do not interleave. The lease expiring bounds
 * recovery if a Worker is evicted mid-operation.
 */
export async function withMutationLock<T>(
  ctx: MutationContext,
  fn: () => Promise<T>,
  options: { timeoutMs?: number; leaseMs?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? MUTATION_LOCK_WAIT_MS;
  const leaseMs = options.leaseMs ?? MUTATION_LOCK_LEASE_MS;
  const owner = crypto.randomUUID();
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    const now = Date.now();
    const current =
      await ctx.kv.getVersioned<MutationLockRecord>(MUTATION_LOCK_KEY);
    if (
      !current ||
      typeof current.value?.expiresAt !== "number" ||
      current.value.expiresAt <= now
    ) {
      const result = await ctx.kv.compareAndSet(
        MUTATION_LOCK_KEY,
        current?.revision ?? null,
        { owner, expiresAt: now + leaseMs },
      );
      if (result.applied) {
        break;
      }
    }
    if (Date.now() >= deadline) {
      throw new MutationError(
        "CONFLICT",
        "League data is being updated by another request. Try again.",
      );
    }
    await wait(MUTATION_LOCK_RETRY_MS);
  }

  try {
    const result = await fn();
    await invalidateReadCache(ctx.kv);
    return result;
  } catch (error) {
    await invalidateReadCache(ctx.kv);
    throw error;
  } finally {
    const current =
      await ctx.kv.getVersioned<MutationLockRecord>(MUTATION_LOCK_KEY);
    if (current && current.value?.owner === owner) {
      if (ctx.kv.compareAndDelete) {
        await ctx.kv.compareAndDelete(MUTATION_LOCK_KEY, current.revision);
      } else {
        await ctx.kv.compareAndSet(MUTATION_LOCK_KEY, current.revision, {
          owner: "",
          expiresAt: 0,
        });
      }
    }
  }
}

/**
 * Atomically allocate the next numeric ID for a collection using a KV
 * compare-and-set counter. The first allocation initializes the counter from
 * the maximum ID already present in the collection so seeded or imported data
 * does not collide with newly created records.
 */
export async function allocateId(
  ctx: MutationContext,
  collection:
    | "seasons"
    | "competitions"
    | "venues"
    | "teams"
    | "players"
    | "matches"
    | "match_events",
  existing: Array<{ id: number }>,
): Promise<number> {
  const key = `state:seq:${collection}`;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const current = await ctx.kv.getVersioned<number>(key);
    if (current !== null) {
      const next = Number(current.value) + 1;
      const result = await ctx.kv.compareAndSet(key, current.revision, next);
      if (result.applied) {
        return next;
      }
      continue;
    }
    const maxExisting = existing.reduce(
      (max, item) => Math.max(max, item.id),
      0,
    );
    const next = maxExisting + 1;
    const result = await ctx.kv.compareAndSet(key, null, next);
    if (result.applied) {
      return next;
    }
  }
  throw new MutationError(
    "CONFLICT",
    "Could not allocate a new record ID after several attempts. Try again.",
  );
}
