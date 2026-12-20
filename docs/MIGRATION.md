# Migrating from a Lower League Manager D1/CSV deployment

The plugin uses EmDash plugin-storage documents, not the original Lower League Manager D1 schema. The migration importer maps existing league data into the plugin's collections, preserves numeric IDs and relationships, and produces a validation report.

## Importer API

The importer is exported from `emdash-plugin-lower-league-manager/migration`, with Node file helpers in `emdash-plugin-lower-league-manager/migration/node`:

```ts
import { createEmDashLeagueStorage } from "emdash-plugin-lower-league-manager/server";
import {
  formatMigrationReport,
  importLegacyLeague,
} from "emdash-plugin-lower-league-manager/migration";
import { createCsvDirectorySource } from "emdash-plugin-lower-league-manager/migration/node";

const storage = await createEmDashLeagueStorage();
const report = await importLegacyLeague(
  storage,
  createCsvDirectorySource("./migration-data"),
  {
    dryRun: true,
    uploadCrest: async ({ teamId, mimeType, bytes, updatedAt }) => {
      // Upload to the EmDash media library and return its ID and public URL.
      return { mediaId: "media-id", url: "/_emdash/api/media/file/crest.png" };
    },
  },
);

console.log(formatMigrationReport(report));
if (!report.ok) throw new Error("Migration validation failed.");
```

Run the importer inside an EmDash/Astro server context where `createEmDashLeagueStorage()` can access the host database (for example a temporary admin-only route or the host's migration runner). Use `dryRun: true` first, inspect the report, then run with `dryRun: false` or omit the option.

The importer is streaming and idempotent:

- CSV inputs are parsed chunk-by-chunk and D1 inputs are read in keyset-paginated rowid pages.
- Documents are upserted by stable numeric or composite ID. Re-running the same source reports unchanged rows and writes only differences.
- Existing destination documents that are not present in the source are left untouched; the importer never deletes destination data.
- `dryRun` stages records in memory so references between imported datasets still validate, but writes nothing to storage and never calls `uploadCrest`.

## Admin CSV import

Hosts that do not want to run importer code can use the plugin's **Import** admin tab. It posts `multipart/form-data` to the private `admin/import/run` route with:

- One or more file parts named after their dataset (`seasons.csv`, `players.csv`, `team_crests.csv`, and so on; the part field name may be `files` or the dataset name).
- `dry_run=true` (default in the UI) to validate without writing data or uploading crests, or `dry_run=false` to apply the import.

Limits: each file part must be 1 MB or smaller (and no larger than the EmDash plugin route multipart limit) and the total upload is capped at 8 MB. The route returns `{ report, formatted }`, where `report` is the same `MigrationReport` shape as the programmatic importer and `formatted` is `formatMigrationReport(report)`. Crest rows are uploaded to the EmDash media library as `team-<id>-crest.<png|jpg|webp>` when the host provides `ctx.media.upload`; otherwise they are skipped with `CREST_UPLOAD_SKIPPED`. Import runs take the same mutation lock as admin edits so they cannot interleave with other writes.

The admin Import page is under `/_emdash/admin/plugins/lower-league-manager/import` and requires `plugins:read` (Editor or Admin). It lists dataset counts and row-level validation issues, and is safe to re-run against an unchanged bundle.

## Sources

### Full-fidelity CSV bundle

Pass a directory containing `<dataset>.csv` files to `createCsvDirectorySource`, or explicit paths to `createCsvFileSource({ seasons: "./seasons.csv", ... })`. Headers must match the source table column names (case-insensitive, trimmed). Extra unknown columns are ignored.

The dataset filenames and source columns are:

- `seasons.csv`: `id,name,slug,start_date,end_date,is_current,points_win,points_draw,points_loss,tiebreakers,created_at,updated_at`
- `venues.csv`: `id,name,slug,address_line1,address_line2,city,region,postal_code,country,notes,latitude,longitude,created_at,updated_at` (`latitude`/`longitude` are optional)
- `teams.csv`: `id,name,slug,short_name,home_venue_id,notes,created_at,updated_at`
- `players.csv`: `id,first_name,last_name,display_name,slug,position,nationality,photo_url,photo_media_id,photo_consent,bio,is_active,created_at,updated_at`
- `competitions.csv`: `id,season_id,name,slug,kind,description,display_order,created_at,updated_at`
- `competition_teams.csv`: `competition_id,team_id,created_at`
- `squad_members.csv`: `season_id,team_id,player_id,shirt_number,created_at,updated_at`
- `matches.csv`: `id,competition_id,matchweek,home_team_id,away_team_id,venue_id,kickoff_at,status,home_score,away_score,notes,created_at,updated_at`
- `match_live_state.csv`: `match_id,home_score,away_score,started_at,updated_at`
- `player_match_stats.csv`: `match_id,player_id,team_id,started,minutes_played,goals,assists,yellow_cards,red_cards,clean_sheet,goals_conceded,created_at,updated_at`
- `match_events.csv`: `id,match_id,team_id,player_id,related_player_id,event_type,minute,stoppage_minute,created_at` (optional `reason` and `related_event_id` columns are also supported)
- `team_crests.csv`: `team_id,mime_type,image_base64,updated_at` (`image` is accepted in place of `image_base64`)

CSV files may be UTF-8 with a BOM, use RFC 4180 quoting, and have LF or CRLF line endings. Timestamps and optional fields may be omitted; defaults and existing destination values are used where appropriate. The human-readable `/admin/export/*.csv` downloads are reporting summaries and do not include every ID and relationship, so use full-table CSV exports (for example from `sqlite3` with `.headers on` / `.mode csv` or your D1 export tool) for a lossless migration.

### Direct D1 source

If the legacy database is available as a Cloudflare D1 binding or D1-compatible adapter, read it directly:

```ts
import { createD1LegacySource } from "emdash-plugin-lower-league-manager/migration";

const report = await importLegacyLeague(
  storage,
  createD1LegacySource(env.LEGACY_LLM_DB),
  { dryRun: true, uploadCrest },
);
```

`createD1LegacySource` reads all declared tables from the source database using paginated `rowid` keyset queries and treats missing optional tables (such as `team_crests` or `match_live_state`) as absent. It reads `team_crests.image` BLOB bytes directly.

## Export order

The importer always processes datasets reference-first, regardless of file order:

1. Seasons
2. Venues
3. Teams
4. Players
5. Competitions and memberships
6. Rosters
7. Fixtures/results
8. Live match state
9. Player box scores
10. Match events
11. Team crests

## Field mapping

- Preserve numeric IDs for seasons, competitions, venues, teams, players, matches, and events so external links and stats references stay stable.
- Store slug values exactly as exported for public URLs; invalid slugs are rejected rather than rewritten.
- Map status `cancelled` to `cancelled` (displayed as "Canceled") and keep completed scores only for completed matches. Non-completed rows with scores import with scores cleared and a `SCORES_DROPPED` warning.
- Convert `team_crests` blobs by uploading images to the EmDash media library, then store `crest_media_id`, `crest_url`, and `crest_updated_at` on the team document. Without an `uploadCrest` callback, crest rows are skipped with a `CREST_UPLOAD_SKIPPED` warning. Existing crests are preserved by re-imports when the source team table has no crest columns.
- Preserve venue `latitude`/`longitude` pairs when present; missing columns keep existing coordinates, while malformed or out-of-range pairs are cleared with an `INVALID_COORDINATES` warning.
- Preserve `nationality` codes (accepts country names too; unrecognized values are cleared with an `INVALID_NATIONALITY` warning).
- Preserve `photo_consent`: a player photo URL is cleared with a `PHOTO_CONSENT_MISSING` warning unless consent is explicitly confirmed. Optional `photo_media_id` values are preserved.
- Keep `match_events.related_player_id` as the assist provider for goals; clear it with an `ASSIST_CLEARED` warning on non-scoring events and clear player references when deleting players during migration.
- Missing or invalid URLs on optional photo/crest fields are cleared with warnings; malformed required fields, duplicate slugs/names/shirt numbers, and missing references are reported as errors and that row is skipped.
- Invalid rows are skipped without aborting the stream; dependent rows will report their own missing references. Header errors are reported once per dataset.

## Validation report

`importLegacyLeague` returns a `MigrationReport`:

- `ok`: true when there are no error-level issues.
- `dryRun`: whether the run was staged without writes.
- `datasets`: per-dataset `present`, `total`, `imported`, `updated`, `unchanged`, `skipped`, and `warnings` counts.
- `issues`: error and warning objects with `dataset`, `code`, `message`, and optional `row`, `recordId`, and `field`.
- `totals`: aggregate counts including `errors`.

Use `formatMigrationReport(report)` for a terminal/CI-friendly summary. Common issue codes include `HEADER_MISSING`, `CSV_ROW_MALFORMED`, `SOURCE_ERROR`, `DUPLICATE_SLUG`, `DUPLICATE_NAME`, `DUPLICATE_SHIRT`, `MISSING_REFERENCE`, `INVALID_VALUE`, `PHOTO_CONSENT_MISSING`, `INVALID_COORDINATES`, `SCORES_DROPPED`, `ASSIST_CLEARED`, `CURRENT_SEASON_REPLACED`, `CREST_MIME_MISMATCH`, `CREST_UPLOAD_SKIPPED`, and `CREST_UPLOAD_FAILED`.

## Verification

After import, compare the plugin's public standings, player stats, team stats, CSV exports, and fixture counts against the source deployment. Run `seedSampleLeague` only for local evaluation, not production data. Validate in a disposable EmDash environment with `dryRun: true`, then apply and repeat the same import to confirm all rows report `unchanged`.
