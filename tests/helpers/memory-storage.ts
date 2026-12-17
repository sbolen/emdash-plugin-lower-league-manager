import type { StorageCollection } from "emdash";
import type {
  LeagueStorage,
  QueryOptions,
  StorageWhereClause,
} from "../../src/storage/league-storage";
import { STORAGE_COLLECTIONS } from "../../src/storage/schema";

interface MemoryRow<T> {
  data: T;
  revision: string;
  createdAt: string;
  updatedAt: string;
}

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

class MemoryCollection<T> implements StorageCollection<T> {
  private rows = new Map<string, MemoryRow<T>>();
  private sequence = 0;

  constructor(private readonly indexedFields: Set<string>) {}

  private assertField(field: string): void {
    if (!this.indexedFields.has(field)) {
      throw new Error(`Cannot query non-indexed field '${field}'.`);
    }
  }

  async get(id: string): Promise<T | null> {
    const row = this.rows.get(id);
    return row ? clone(row.data) : null;
  }

  async put(id: string, data: T): Promise<void> {
    const now = new Date(
      Date.UTC(2026, 0, 1, 0, 0, this.sequence++),
    ).toISOString();
    const existing = this.rows.get(id);
    this.rows.set(id, {
      data: clone(data),
      revision: crypto.randomUUID(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
  }

  async delete(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }

  async exists(id: string): Promise<boolean> {
    return this.rows.has(id);
  }

  async getVersioned(id: string) {
    const row = this.rows.get(id);
    return row ? { value: clone(row.data), revision: row.revision } : null;
  }

  async compareAndSet(id: string, expectedRevision: string | null, data: T) {
    const current = this.rows.get(id);
    if (
      expectedRevision === null
        ? current !== undefined
        : current?.revision !== expectedRevision
    ) {
      return { applied: false as const };
    }
    await this.put(id, data);
    return { applied: true as const, revision: this.rows.get(id)!.revision };
  }

  async compareAndDelete(id: string, expectedRevision: string) {
    const current = this.rows.get(id);
    if (!current || current.revision !== expectedRevision) {
      return { applied: false };
    }
    return { applied: await this.delete(id) };
  }

  async getMany(ids: string[]) {
    const result = new Map<string, T>();
    for (const id of ids) {
      const row = this.rows.get(id);
      if (row) result.set(id, clone(row.data));
    }
    return result;
  }

  async putMany(items: Array<{ id: string; data: T }>): Promise<void> {
    for (const item of items) {
      await this.put(item.id, item.data);
    }
  }

  async deleteMany(ids: string[]): Promise<number> {
    let deleted = 0;
    for (const id of ids) {
      if (await this.delete(id)) deleted += 1;
    }
    return deleted;
  }

  async query(options: QueryOptions = {}) {
    const where = (options.where ?? {}) as StorageWhereClause;
    for (const field of Object.keys(where)) {
      this.assertField(field);
    }
    const orderEntries = Object.entries(options.orderBy ?? {});
    for (const [field] of orderEntries) {
      this.assertField(field);
    }
    const rows = [...this.rows.entries()]
      .filter(([, row]) => {
        const data = row.data as Record<string, unknown>;
        return Object.entries(where).every(([field, condition]) =>
          matchesWhere(data[field], condition),
        );
      })
      .sort(([leftId, left], [rightId, right]) => {
        if (orderEntries.length === 0) {
          return (
            left.createdAt.localeCompare(right.createdAt) ||
            leftId.localeCompare(rightId)
          );
        }
        for (const [field, direction] of orderEntries) {
          const leftValue = (left.data as Record<string, unknown>)[field];
          const rightValue = (right.data as Record<string, unknown>)[field];
          const comparison = compareValues(leftValue, rightValue);
          if (comparison !== 0) {
            return direction === "desc" ? -comparison : comparison;
          }
        }
        return leftId.localeCompare(rightId);
      });

    const offset = options.cursor ? Number(options.cursor) : 0;
    const limit = Math.max(1, Math.min(options.limit ?? 50, 100));
    const pageRows = rows.slice(offset, offset + limit);
    const nextOffset = offset + pageRows.length;
    return {
      items: pageRows.map(([id, row]) => ({ id, data: clone(row.data) })),
      cursor: nextOffset < rows.length ? String(nextOffset) : undefined,
      hasMore: nextOffset < rows.length,
    };
  }

  async count(where?: StorageWhereClause): Promise<number> {
    if (!where || Object.keys(where).length === 0) {
      return this.rows.size;
    }
    const result = await this.query({ where });
    return result.hasMore ? this.rows.size : result.items.length;
  }

  async updateIf(): Promise<never> {
    throw new Error(
      "updateIf is not implemented by the in-memory test collection.",
    );
  }
}

export function createMemoryLeagueStorage(): LeagueStorage {
  const accessors: Record<string, StorageCollection> = {};
  for (const [name, raw] of Object.entries(STORAGE_COLLECTIONS)) {
    const declaration = raw as {
      indexes: Array<string | string[]>;
      uniqueIndexes?: Array<string | string[]>;
    };
    const fields = new Set<string>();
    for (const index of [
      ...declaration.indexes,
      ...(declaration.uniqueIndexes ?? []),
    ]) {
      if (Array.isArray(index)) {
        index.forEach((field) => fields.add(field));
      } else {
        fields.add(index);
      }
    }
    accessors[name] = new MemoryCollection(fields);
  }
  return accessors as unknown as LeagueStorage;
}
