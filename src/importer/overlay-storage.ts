import type { StorageCollection } from "emdash";
import type {
  LeagueStorage,
  QueryOptions,
  StorageWhereClause,
} from "../storage/league-storage";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function matchesWhere(value: unknown, condition: unknown): boolean {
  if (condition === null) {
    return value === null || value === undefined;
  }
  if (typeof condition === "object" && condition !== null) {
    const record = condition as Record<string, unknown>;
    if (Array.isArray(record.in)) {
      return record.in.some((entry) => matchesWhere(value, entry));
    }
    if (typeof record.startsWith === "string") {
      return typeof value === "string" && value.startsWith(record.startsWith);
    }
    if (typeof value !== "number") {
      return false;
    }
    if (typeof record.gt === "number" && !(value > record.gt)) return false;
    if (typeof record.gte === "number" && !(value >= record.gte)) return false;
    if (typeof record.lt === "number" && !(value < record.lt)) return false;
    if (typeof record.lte === "number" && !(value <= record.lte)) return false;
    return true;
  }
  return value === condition;
}

function matchesAll(
  data: unknown,
  where: StorageWhereClause | undefined,
): boolean {
  if (!where || typeof data !== "object" || data === null) {
    return true;
  }
  const record = data as Record<string, unknown>;
  return Object.entries(where).every(([field, condition]) =>
    matchesWhere(record[field], condition),
  );
}

function compareValues(left: unknown, right: unknown): number {
  if (left === right) return 0;
  if (left === null || left === undefined) return -1;
  if (right === null || right === undefined) return 1;
  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }
  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
  });
}

class OverlayCollection<T> implements StorageCollection<T> {
  private staged = new Map<string, T>();
  private deleted = new Set<string>();

  constructor(private readonly base: StorageCollection<T>) {}

  async get(id: string): Promise<T | null> {
    if (this.deleted.has(id)) {
      return null;
    }
    if (this.staged.has(id)) {
      return clone(this.staged.get(id)!);
    }
    return this.base.get(id);
  }

  async put(id: string, data: T): Promise<void> {
    this.deleted.delete(id);
    this.staged.set(id, clone(data));
  }

  async putMany(items: Array<{ id: string; data: T }>): Promise<void> {
    for (const item of items) {
      await this.put(item.id, item.data);
    }
  }

  async delete(id: string): Promise<boolean> {
    const exists = await this.exists(id);
    this.staged.delete(id);
    this.deleted.add(id);
    return exists;
  }

  async deleteMany(ids: string[]): Promise<number> {
    let deleted = 0;
    for (const id of ids) {
      if (await this.delete(id)) deleted += 1;
    }
    return deleted;
  }

  async exists(id: string): Promise<boolean> {
    return (await this.get(id)) !== null;
  }

  async getMany(ids: string[]): Promise<Map<string, T>> {
    const result = new Map<string, T>();
    for (const id of ids) {
      const value = await this.get(id);
      if (value !== null) result.set(id, value);
    }
    return result;
  }

  async getVersioned(id: string) {
    const value = await this.get(id);
    if (value === null) {
      return null;
    }
    return { value, revision: `overlay:${id}` };
  }

  async compareAndSet(): Promise<never> {
    throw new Error(
      "compareAndSet is not supported on the dry-run migration overlay.",
    );
  }

  async compareAndDelete(): Promise<never> {
    throw new Error(
      "compareAndDelete is not supported on the dry-run migration overlay.",
    );
  }

  async query(options: QueryOptions = {}) {
    const where = options.where ?? {};
    const orderEntries = Object.entries(options.orderBy ?? {});
    const items = new Map<string, T>();

    let cursor: string | undefined;
    do {
      const page = await this.base.query({
        ...options,
        where,
        limit: 100,
        cursor,
      });
      for (const item of page.items) {
        items.set(item.id, item.data);
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    for (const id of this.deleted) {
      items.delete(id);
    }
    for (const [id, data] of this.staged) {
      if (matchesAll(data, where)) {
        items.set(id, clone(data));
      } else {
        items.delete(id);
      }
    }

    let entries = [...items.entries()].map(([id, data]) => ({ id, data }));
    if (orderEntries.length > 0) {
      entries = entries.sort((left, right) => {
        for (const [field, direction] of orderEntries) {
          const comparison = compareValues(
            (left.data as Record<string, unknown>)[field],
            (right.data as Record<string, unknown>)[field],
          );
          if (comparison !== 0) {
            return direction === "desc" ? -comparison : comparison;
          }
        }
        return left.id.localeCompare(right.id);
      });
    }

    const offset = options.cursor ? Number(options.cursor) || 0 : 0;
    const limit = Math.max(1, Math.min(options.limit ?? 50, 100));
    const pageRows = entries.slice(offset, offset + limit);
    const nextOffset = offset + pageRows.length;
    return {
      items: pageRows.map((item) => ({ id: item.id, data: clone(item.data) })),
      cursor: nextOffset < entries.length ? String(nextOffset) : undefined,
      hasMore: nextOffset < entries.length,
    };
  }

  async count(where?: StorageWhereClause): Promise<number> {
    let total = 0;
    let cursor: string | undefined;
    do {
      const page = await this.query({ where, cursor, limit: 100 });
      total += page.items.length;
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return total;
  }

  async updateIf(): Promise<never> {
    throw new Error(
      "updateIf is not supported on the dry-run migration overlay.",
    );
  }
}

/**
 * Wrap a storage facade so writes stay in memory for the duration of a
 * dry-run import. Reads and queries see both existing and staged records.
 */
export function createOverlayLeagueStorage(base: LeagueStorage): LeagueStorage {
  const result: Record<string, StorageCollection<unknown>> = {};
  for (const name of Object.keys(base)) {
    const collection = base[
      name as keyof LeagueStorage
    ] as StorageCollection<unknown>;
    result[name] = new OverlayCollection(collection);
  }
  return result as unknown as LeagueStorage;
}
