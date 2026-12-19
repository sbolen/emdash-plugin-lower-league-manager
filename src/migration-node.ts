import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { openCsvSource } from "./importer/csv";
import {
  MIGRATION_DATASETS,
  type LegacyDataSource,
  type MigrationDataset,
} from "./importer";

export type CsvFileMap = Partial<Record<MigrationDataset, string>>;

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  );
}

/**
 * Read canonical migration CSV files from explicit paths. Missing files are
 * treated as absent datasets. Each file is streamed from disk when opened.
 */
export function createCsvFileSource(files: CsvFileMap): LegacyDataSource {
  return {
    async open(dataset) {
      const filePath = files[dataset];
      if (!filePath) {
        return null;
      }
      try {
        const info = await stat(filePath);
        if (!info.isFile()) {
          throw new Error(`Migration CSV path is not a file: ${filePath}`);
        }
      } catch (error) {
        if (isMissingFileError(error)) {
          return null;
        }
        throw error;
      }
      return openCsvSource(createReadStream(filePath));
    },
  };
}

/**
 * Read `<dataset>.csv` files from a directory. Supported filenames are the
 * canonical dataset names, for example `seasons.csv`, `matches.csv`, and
 * `team_crests.csv`.
 */
export function createCsvDirectorySource(directory: string): LegacyDataSource {
  const files: CsvFileMap = {};
  for (const dataset of MIGRATION_DATASETS) {
    files[dataset] = path.join(directory, `${dataset}.csv`);
  }
  return createCsvFileSource(files);
}
