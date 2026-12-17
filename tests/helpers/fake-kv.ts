import type { MutationContext, MutationKV } from "../../src/mutations/context";
import type { LeagueStorage } from "../../src/storage/league-storage";

export interface FakeKV extends MutationKV {
  values: Map<string, { value: unknown; revision: string }>;
}

export function createFakeKV(): FakeKV {
  const values = new Map<string, { value: unknown; revision: string }>();
  return {
    values,
    async getVersioned<T>(key: string) {
      const row = values.get(key);
      return row ? { value: row.value as T, revision: row.revision } : null;
    },
    async compareAndSet(key, expectedRevision, value) {
      const current = values.get(key);
      if (
        expectedRevision === null
          ? current !== undefined
          : current?.revision !== expectedRevision
      ) {
        return { applied: false };
      }
      const revision = crypto.randomUUID();
      values.set(key, { value, revision });
      return { applied: true, revision };
    },
  };
}

export function createMutationContext(
  storage: LeagueStorage,
  kv: MutationKV = createFakeKV(),
  clock?: { value: string },
): MutationContext {
  return {
    storage,
    kv,
    now: clock ? () => clock.value : undefined,
  };
}
