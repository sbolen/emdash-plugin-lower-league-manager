import { MIGRATION_DATASETS } from "./types";
import type {
  LegacyDataSource,
  LegacySourceReader,
  MigrationDataset,
  MigrationSourceRecord,
} from "./types";

export interface LegacyD1Result<T> {
  results?: T[];
}

export interface LegacyD1Statement {
  bind(...values: unknown[]): LegacyD1Statement;
  all<T = Record<string, unknown>>(): Promise<LegacyD1Result<T>>;
}

export interface LegacyD1Database {
  prepare(query: string): LegacyD1Statement;
}

export interface LegacyD1SourceOptions {
  /** Rows fetched per keyset page. Defaults to 250. */
  pageSize?: number;
}

const KNOWN_DATASETS = new Set<string>(MIGRATION_DATASETS);

/**
 * Read legacy Lower League Manager tables directly from a Cloudflare D1
 * binding (or any compatible D1-like adapter). Rows are yielded page by page
 * using SQLite rowids, so importing does not materialize an entire table.
 */
export function createD1LegacySource(
  db: LegacyD1Database,
  options: LegacyD1SourceOptions = {},
): LegacyDataSource {
  const pageSize = Math.max(1, Math.min(options.pageSize ?? 250, 1000));

  async function tableExists(table: string): Promise<boolean> {
    const result = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
      )
      .bind(table)
      .all<{ name: string }>();
    return (result.results ?? []).length > 0;
  }

  return {
    async open(dataset: MigrationDataset): Promise<LegacySourceReader | null> {
      if (!KNOWN_DATASETS.has(dataset)) {
        return null;
      }
      if (!(await tableExists(dataset))) {
        return null;
      }

      async function* records(): AsyncGenerator<MigrationSourceRecord> {
        let cursor = 0;
        let rowNumber = 0;
        const query =
          `SELECT rowid AS __source_rowid, * FROM "${dataset}" ` +
          "WHERE rowid > ? ORDER BY rowid ASC LIMIT ?";

        while (true) {
          const page = await db
            .prepare(query)
            .bind(cursor, pageSize)
            .all<Record<string, unknown>>();
          const rows = page.results ?? [];
          if (rows.length === 0) {
            return;
          }
          for (const raw of rows) {
            rowNumber += 1;
            const { __source_rowid, ...values } = raw;
            const rowid = Number(__source_rowid);
            if (Number.isSafeInteger(rowid)) {
              cursor = rowid;
            } else {
              cursor += 1;
            }
            yield { values, rowNumber };
          }
          if (rows.length < pageSize) {
            return;
          }
        }
      }

      return { records: records() };
    },
  };
}
