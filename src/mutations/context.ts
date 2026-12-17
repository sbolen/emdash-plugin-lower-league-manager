import type { LeagueStorage } from "../storage/league-storage";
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
