import type { CrestMimeType } from "../lib/crests";

export const MIGRATION_DATASETS = [
  "seasons",
  "venues",
  "teams",
  "players",
  "competitions",
  "competition_teams",
  "squad_members",
  "matches",
  "match_live_state",
  "player_match_stats",
  "match_events",
  "team_crests",
] as const;

export type MigrationDataset = (typeof MIGRATION_DATASETS)[number];

export interface MigrationSourceRecord {
  values: Record<string, unknown>;
  /** 1-based data row number in the source, excluding the header row. */
  rowNumber?: number;
  /** Set by a source that could not materialize a single row. */
  error?: string;
}

export interface LegacySourceReader {
  /** Source column names, when known. Used for early missing-column reports. */
  headers?: readonly string[];
  records: AsyncIterable<MigrationSourceRecord>;
}

export interface LegacyDataSource {
  open(
    dataset: MigrationDataset,
  ): Promise<LegacySourceReader | null> | LegacySourceReader | null;
}

export interface CrestUploadInput {
  teamId: number;
  mimeType: CrestMimeType;
  bytes: Uint8Array;
  updatedAt: string;
}

export interface CrestUploadResult {
  mediaId: string | null;
  url: string;
}

export type CrestUploader = (
  input: CrestUploadInput,
) => Promise<CrestUploadResult | null> | CrestUploadResult | null;

export interface ImportLeagueOptions {
  /**
   * Validate and stage the import without writing to the destination storage
   * or uploading crest media. Staged records are visible during validation so
   * references between imported datasets resolve correctly.
   */
  dryRun?: boolean;
  /** Override the clock for deterministic tests. */
  now?: string;
  /**
   * Upload a legacy team crest to the host's EmDash media library and return
   * the media item ID and public URL. Required to migrate team_crests rows.
   */
  uploadCrest?: CrestUploader;
}

export interface MigrationIssue {
  level: "error" | "warning";
  dataset: MigrationDataset;
  code: string;
  message: string;
  field?: string;
  row?: number;
  recordId?: string;
}

export interface MigrationDatasetReport {
  dataset: MigrationDataset;
  present: boolean;
  total: number;
  imported: number;
  updated: number;
  unchanged: number;
  skipped: number;
  warnings: number;
}

export interface MigrationTotals {
  total: number;
  imported: number;
  updated: number;
  unchanged: number;
  skipped: number;
  warnings: number;
  errors: number;
}

export interface MigrationReport {
  ok: boolean;
  dryRun: boolean;
  startedAt: string;
  datasets: MigrationDatasetReport[];
  issues: MigrationIssue[];
  totals: MigrationTotals;
}
