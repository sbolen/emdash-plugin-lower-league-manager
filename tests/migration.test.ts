import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createCsvSource,
  formatMigrationReport,
  importLegacyLeague,
  type CrestUploadInput,
  type MigrationDataset,
} from "../src/migration";
import {
  createCsvDirectorySource,
  createCsvFileSource,
} from "../src/migration-node";
import { createD1LegacySource } from "../src/importer/d1";
import {
  getStandingsForCompetition,
  resolvePublicContext,
} from "../src/lib/public-data";
import type { LeagueStorage } from "../src/storage/league-storage";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";

const NOW = "2026-12-19T00:00:00.000Z";
const SOURCE_TIME = "2026-11-01T12:00:00.000Z";
const UPDATED_TIME = "2026-11-02T12:00:00.000Z";

function pngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
  ]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function csv(
  headers: string[],
  rows: Array<Array<string | number | null>>,
): string {
  const escape = (value: string | number | null) => {
    if (value === null) return "";
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [
    headers.join(","),
    ...rows.map((row) => row.map(escape).join(",")),
  ].join("\r\n");
}

function sampleCsvSource(
  overrides: Partial<Record<MigrationDataset, string>> = {},
) {
  const crest = Buffer.from(pngBytes(32, 32)).toString("base64");
  const datasets: Partial<Record<MigrationDataset, string>> = {
    seasons: csv(
      [
        "id",
        "name",
        "slug",
        "start_date",
        "end_date",
        "is_current",
        "points_win",
        "points_draw",
        "points_loss",
        "tiebreakers",
        "created_at",
        "updated_at",
      ],
      [
        [
          4,
          "2026 Fall",
          "2026-fall",
          "2026-08-15",
          "2026-11-30",
          1,
          3,
          1,
          0,
          '["goal_difference","goals_scored"]',
          SOURCE_TIME,
          SOURCE_TIME,
        ],
        [
          5,
          "2027 Spring",
          "2027-spring",
          "2027-02-01",
          "2027-05-30",
          0,
          3,
          1,
          0,
          null,
          SOURCE_TIME,
          SOURCE_TIME,
        ],
      ],
    ),
    venues: csv(
      [
        "id",
        "name",
        "slug",
        "address_line1",
        "address_line2",
        "city",
        "region",
        "postal_code",
        "country",
        "notes",
        "latitude",
        "longitude",
        "created_at",
        "updated_at",
      ],
      [
        [
          3,
          "Riverside Park",
          "riverside-park",
          "1 Park Way",
          null,
          "Springfield",
          "IL",
          "62701",
          "US",
          "Parking behind the clubhouse",
          "39.7817",
          "-89.6501",
          SOURCE_TIME,
          SOURCE_TIME,
        ],
        [
          4,
          "Harbor Field",
          "harbor-field",
          null,
          null,
          "Lakeview",
          "IL",
          null,
          null,
          null,
          "91",
          "0",
          SOURCE_TIME,
          SOURCE_TIME,
        ],
      ],
    ),
    teams: csv(
      [
        "id",
        "name",
        "slug",
        "short_name",
        "home_venue_id",
        "notes",
        "created_at",
        "updated_at",
      ],
      [
        [
          7,
          "Riverside Athletic",
          "riverside-athletic",
          "RIV",
          3,
          "Founding club",
          SOURCE_TIME,
          SOURCE_TIME,
        ],
        [
          8,
          "Harbor City",
          "harbor-city",
          "HAR",
          4,
          null,
          SOURCE_TIME,
          SOURCE_TIME,
        ],
      ],
    ),
    players: csv(
      [
        "id",
        "first_name",
        "last_name",
        "display_name",
        "slug",
        "position",
        "nationality",
        "photo_url",
        "photo_media_id",
        "photo_consent",
        "bio",
        "is_active",
        "created_at",
        "updated_at",
      ],
      [
        [
          10,
          "Sam",
          "Rivera",
          "Sam Rivera",
          "sam-rivera",
          "MF",
          "England",
          "/photos/sam.png",
          "media-player-10",
          1,
          "Set-piece taker",
          1,
          SOURCE_TIME,
          SOURCE_TIME,
        ],
        [
          11,
          "Owen",
          "Patel",
          null,
          "owen-patel",
          "FW",
          "US",
          "/photos/owen.png",
          null,
          0,
          null,
          0,
          SOURCE_TIME,
          SOURCE_TIME,
        ],
      ],
    ),
    competitions: csv(
      [
        "id",
        "season_id",
        "name",
        "slug",
        "kind",
        "description",
        "display_order",
        "created_at",
        "updated_at",
      ],
      [
        [
          2,
          4,
          "4th Division",
          "4th-division",
          "league",
          "Fourth division",
          0,
          SOURCE_TIME,
          SOURCE_TIME,
        ],
      ],
    ),
    competition_teams: csv(
      ["competition_id", "team_id", "created_at"],
      [
        [2, 7, SOURCE_TIME],
        [2, 8, SOURCE_TIME],
      ],
    ),
    squad_members: csv(
      [
        "season_id",
        "team_id",
        "player_id",
        "shirt_number",
        "created_at",
        "updated_at",
      ],
      [
        [4, 7, 10, "00", SOURCE_TIME, SOURCE_TIME],
        [4, 7, 11, "0", SOURCE_TIME, SOURCE_TIME],
      ],
    ),
    matches: csv(
      [
        "id",
        "competition_id",
        "matchweek",
        "home_team_id",
        "away_team_id",
        "venue_id",
        "kickoff_at",
        "status",
        "home_score",
        "away_score",
        "notes",
        "created_at",
        "updated_at",
      ],
      [
        [
          20,
          2,
          1,
          7,
          8,
          3,
          "2026-09-05T18:00",
          "completed",
          2,
          1,
          "Opening day",
          SOURCE_TIME,
          SOURCE_TIME,
        ],
        [
          21,
          2,
          2,
          8,
          7,
          4,
          "2026-09-12T18:00:00",
          "scheduled",
          9,
          9,
          null,
          SOURCE_TIME,
          SOURCE_TIME,
        ],
        [
          22,
          2,
          3,
          7,
          8,
          null,
          "2026-09-19T18:00:00",
          "cancelled",
          null,
          null,
          "Weather",
          SOURCE_TIME,
          SOURCE_TIME,
        ],
      ],
    ),
    match_live_state: csv(
      ["match_id", "home_score", "away_score", "started_at", "updated_at"],
      [[21, 1, 0, SOURCE_TIME, SOURCE_TIME]],
    ),
    player_match_stats: csv(
      [
        "match_id",
        "player_id",
        "team_id",
        "started",
        "minutes_played",
        "goals",
        "assists",
        "yellow_cards",
        "red_cards",
        "clean_sheet",
        "goals_conceded",
        "created_at",
        "updated_at",
      ],
      [
        [20, 10, 7, 1, 90, 1, 1, 0, 0, 0, 1, SOURCE_TIME, SOURCE_TIME],
        [20, 11, 7, 1, 80, 1, 0, 1, 0, 0, 1, SOURCE_TIME, SOURCE_TIME],
        [21, 10, 7, 1, 90, 1, 0, 0, 0, 0, 0, SOURCE_TIME, SOURCE_TIME],
      ],
    ),
    match_events: csv(
      [
        "id",
        "match_id",
        "team_id",
        "player_id",
        "related_player_id",
        "event_type",
        "minute",
        "stoppage_minute",
        "created_at",
      ],
      [
        [30, 20, 7, 10, 11, "goal", 12, 0, SOURCE_TIME],
        [31, 20, 7, 11, 10, "yellow_card", 45, 2, SOURCE_TIME],
        [32, 21, 7, 10, null, "penalty_scored", 90, 3, SOURCE_TIME],
      ],
    ),
    team_crests: csv(
      ["team_id", "mime_type", "image_base64", "updated_at"],
      [[7, "image/png", crest, UPDATED_TIME]],
    ),
    ...overrides,
  };

  return createCsvSource(datasets);
}

describe("legacy league importer", () => {
  let storage: LeagueStorage;

  beforeEach(() => {
    storage = createMemoryLeagueStorage();
  });

  it("imports a full CSV bundle, preserves IDs, and derives valid standings", async () => {
    const uploads: CrestUploadInput[] = [];
    const report = await importLegacyLeague(storage, sampleCsvSource(), {
      now: NOW,
      uploadCrest: (input) => {
        uploads.push(input);
        return {
          mediaId: "media-crest-7",
          url: "/_emdash/api/media/file/crest-7.png",
        };
      },
    });

    expect(report.ok).toBe(true);
    expect(report.dryRun).toBe(false);
    expect(report.totals.errors).toBe(0);
    expect(report.datasets.map((entry) => entry.dataset)).toEqual([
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
    ]);

    expect(await storage.seasons.get("4")).toMatchObject({
      id: 4,
      name: "2026 Fall",
      is_current: 1,
      tiebreakers: '["goal_difference","goals_scored"]',
    });
    expect(await storage.venues.get("3")).toMatchObject({
      address_line1: "1 Park Way",
      city: "Springfield",
      latitude: 39.7817,
      longitude: -89.6501,
    });
    expect(await storage.venues.get("4")).toMatchObject({
      latitude: null,
      longitude: null,
    });
    expect(await storage.teams.get("7")).toMatchObject({
      id: 7,
      home_venue_id: 3,
      crest_media_id: "media-crest-7",
      crest_url: "/_emdash/api/media/file/crest-7.png",
      crest_updated_at: UPDATED_TIME,
    });
    expect(await storage.players.get("11")).toMatchObject({
      photo_url: null,
      photo_media_id: null,
      is_active: 0,
      nationality: "US",
    });
    expect(await storage.players.get("10")).toMatchObject({
      photo_url: "/photos/sam.png",
      photo_media_id: "media-player-10",
      photo_consent: 1,
      nationality: "GB-ENG",
    });
    expect(await storage.squad_members.get("4:7:10")).toMatchObject({
      shirt_number: "00",
      shirt_key: "4:7:00",
    });
    expect(await storage.squad_members.get("4:7:11")).toMatchObject({
      shirt_number: "0",
      shirt_key: "4:7:0",
    });
    expect(await storage.matches.get("20")).toMatchObject({
      status: "completed",
      home_score: 2,
      away_score: 1,
      kickoff_at: "2026-09-05T18:00:00",
    });
    expect(await storage.matches.get("21")).toMatchObject({
      status: "scheduled",
      home_score: null,
      away_score: null,
    });
    expect(await storage.matches.get("22")).toMatchObject({
      status: "cancelled",
      home_score: null,
      away_score: null,
    });
    expect(await storage.live_matches.get("21")).toMatchObject({
      home_score: 1,
      away_score: 0,
    });
    expect(await storage.match_events.get("30")).toMatchObject({
      event_type: "goal",
      player_id: 10,
      related_player_id: 11,
    });
    expect(await storage.match_events.get("31")).toMatchObject({
      event_type: "yellow_card",
      player_id: 11,
      related_player_id: null,
      stoppage_minute: 2,
    });
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          level: "warning",
          code: "PHOTO_CONSENT_MISSING",
          recordId: "11",
        }),
        expect.objectContaining({
          level: "warning",
          code: "SCORES_DROPPED",
          recordId: "21",
        }),
        expect.objectContaining({
          level: "warning",
          code: "ASSIST_CLEARED",
          recordId: "31",
        }),
        expect.objectContaining({
          level: "warning",
          code: "INVALID_COORDINATES",
          recordId: "4",
        }),
      ]),
    );
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({
      teamId: 7,
      mimeType: "image/png",
      updatedAt: UPDATED_TIME,
    });

    const context = await resolvePublicContext(
      storage,
      new URL("https://example.test/table"),
    );
    const table = await getStandingsForCompetition(
      storage,
      context.season!,
      context.competition!,
    );
    expect(table[0]).toMatchObject({
      teamName: "Riverside Athletic",
      played: 1,
      won: 1,
      points: 3,
    });
  });

  it("is idempotent across repeated runs and does not re-upload unchanged crests", async () => {
    let uploads = 0;
    const uploader = () => {
      uploads += 1;
      return {
        mediaId: "media-crest-7",
        url: "/_emdash/api/media/file/crest-7.png",
      };
    };
    const first = await importLegacyLeague(storage, sampleCsvSource(), {
      now: NOW,
      uploadCrest: uploader,
    });
    expect(first.ok).toBe(true);
    expect(first.totals.imported).toBeGreaterThan(0);

    const second = await importLegacyLeague(storage, sampleCsvSource(), {
      now: "2026-12-20T00:00:00.000Z",
      uploadCrest: uploader,
    });
    expect(second.ok).toBe(true);
    expect(second.totals.imported).toBe(0);
    expect(second.totals.updated).toBe(0);
    expect(second.totals.skipped).toBe(0);
    expect(second.totals.unchanged).toBe(first.totals.imported);
    expect(uploads).toBe(1);
    expect(await storage.teams.get("7")).toMatchObject({
      crest_updated_at: UPDATED_TIME,
      updated_at: SOURCE_TIME,
    });
  });

  it("supports dry-run validation against staged records without writing", async () => {
    let uploads = 0;
    const report = await importLegacyLeague(storage, sampleCsvSource(), {
      now: NOW,
      dryRun: true,
      uploadCrest: () => {
        uploads += 1;
        return { mediaId: "media", url: "/media/crest.png" };
      },
    });
    expect(report.ok).toBe(true);
    expect(report.dryRun).toBe(true);
    expect(report.totals.imported).toBeGreaterThan(0);
    expect(
      report.datasets.find((d) => d.dataset === "team_crests"),
    ).toMatchObject({
      present: true,
      imported: 1,
    });
    expect(uploads).toBe(0);
    expect(await storage.seasons.get("4")).toBeNull();
    expect(await storage.matches.get("20")).toBeNull();
    expect(await storage.teams.get("7")).toBeNull();
  });

  it("reports validation errors, skips invalid rows, and keeps valid rows", async () => {
    const source = createCsvSource({
      seasons: csv(
        ["id", "name", "slug", "is_current"],
        [
          [1, "2026 Fall", "2026-fall", 1],
          [2, "Duplicate Slug", "2026-fall", 0],
          [3, "Second Current", "second-current", 1],
          [4, "", "missing-name", 0],
        ],
      ),
      venues: csv(["id", "name", "slug"], [[1, "Park", "park"]]),
      teams: csv(
        ["id", "name", "slug", "home_venue_id"],
        [
          [1, "Riverside", "riverside", 1],
          [2, "Bad Venue", "bad-venue", 99],
        ],
      ),
      players: csv(
        [
          "id",
          "first_name",
          "last_name",
          "slug",
          "nationality",
          "photo_url",
          "photo_consent",
        ],
        [[1, "Sam", "Rivera", "sam-rivera", "Atlantis", "ftp://bad", 1]],
      ),
      competitions: csv(
        ["id", "season_id", "name", "slug", "kind"],
        [[1, 1, "League", "league", "league"]],
      ),
      matches: csv(
        [
          "id",
          "competition_id",
          "home_team_id",
          "away_team_id",
          "kickoff_at",
          "status",
          "home_score",
          "away_score",
        ],
        [
          [1, 1, 1, 2, "2026-09-01T18:00:00", "completed", null, 1],
          [2, 1, 1, 999, "2026-09-02T18:00:00", "scheduled", null, null],
        ],
      ),
      squad_members: csv(
        ["season_id", "team_id", "player_id", "shirt_number"],
        [
          [1, 1, 1, "80"],
          [3, 1, 1, "abc"],
        ],
      ),
      competition_teams: csv(["competition_id", "team_id"], [[1, 1]]),
      player_match_stats: csv(
        ["match_id", "player_id", "team_id"],
        [[1, 1, 777]],
      ),
      match_events: csv(
        ["id", "match_id", "team_id", "event_type", "minute"],
        [[1, 1, 1, "own_goal", 200]],
      ),
    });

    const report = await importLegacyLeague(storage, source, { now: NOW });
    expect(report.ok).toBe(false);
    const codes = report.issues
      .filter((issue) => issue.level === "error")
      .map((issue) => issue.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "DUPLICATE_SLUG",
        "REQUIRED_FIELD",
        "MISSING_REFERENCE",
        "INVALID_VALUE",
      ]),
    );
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          level: "warning",
          code: "CURRENT_SEASON_DUPLICATE",
          recordId: "3",
        }),
      ]),
    );
    await expect(storage.seasons.get("1")).resolves.toMatchObject({
      name: "2026 Fall",
      is_current: 1,
    });
    expect(await storage.seasons.get("2")).toBeNull();
    expect(await storage.seasons.get("3")).toMatchObject({ is_current: 0 });
    expect(await storage.seasons.get("4")).toBeNull();
    expect((await storage.players.get("1"))?.photo_url).toBeNull();
    expect((await storage.players.get("1"))?.nationality).toBeNull();
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          level: "warning",
          code: "INVALID_NATIONALITY",
          recordId: "1",
        }),
      ]),
    );
    expect(await storage.teams.get("2")).toBeNull();
    expect(await storage.matches.get("1")).toBeNull();
    expect(await storage.matches.get("2")).toBeNull();
    expect(await storage.match_events.get("1")).toBeNull();
    expect(await storage.squad_members.get("1:1:1")).not.toBeNull();
    expect(await storage.squad_members.get("3:1:1")).toBeNull();
  });

  it("reports missing required columns instead of importing a malformed dataset", async () => {
    const report = await importLegacyLeague(
      storage,
      createCsvSource({
        teams: "id,slug\n1,riverside\n",
      }),
      { now: NOW },
    );
    expect(report.ok).toBe(false);
    expect(report.datasets.find((d) => d.dataset === "teams")).toMatchObject({
      present: true,
      total: 0,
      skipped: 0,
    });
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dataset: "teams",
          code: "HEADER_MISSING",
          message: expect.stringContaining("name"),
        }),
      ]),
    );
  });

  it("warns when crests exist but no uploader is configured", async () => {
    const report = await importLegacyLeague(storage, sampleCsvSource(), {
      now: NOW,
    });
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dataset: "team_crests",
          level: "warning",
          code: "CREST_UPLOAD_SKIPPED",
          recordId: "7",
        }),
      ]),
    );
    expect((await storage.teams.get("7"))?.crest_url).toBeNull();
  });

  it("demotes an existing current season when the source selects another season", async () => {
    await storage.seasons.put("1", {
      id: 1,
      name: "2025 Fall",
      slug: "2025-fall",
      start_date: "2025-08-01",
      end_date: "2025-11-30",
      is_current: 1,
      points_win: 3,
      points_draw: 1,
      points_loss: 0,
      tiebreakers: '["goal_difference"]',
      created_at: SOURCE_TIME,
      updated_at: SOURCE_TIME,
    });
    const source = () =>
      createCsvSource({
        seasons: csv(
          ["id", "name", "slug", "is_current", "created_at", "updated_at"],
          [[2, "2026 Fall", "2026-fall", 1, SOURCE_TIME, SOURCE_TIME]],
        ),
      });

    const dryRun = await importLegacyLeague(storage, source(), {
      now: NOW,
      dryRun: true,
    });
    expect(dryRun.ok).toBe(true);
    expect(
      dryRun.issues.find((issue) => issue.code === "CURRENT_SEASON_REPLACED"),
    ).toMatchObject({ level: "warning", recordId: "1", dataset: "seasons" });
    expect((await storage.seasons.get("1"))?.is_current).toBe(1);
    expect(await storage.seasons.get("2")).toBeNull();

    const applied = await importLegacyLeague(storage, source(), { now: NOW });
    expect(applied.ok).toBe(true);
    expect((await storage.seasons.get("1"))?.is_current).toBe(0);
    expect((await storage.seasons.get("2"))?.is_current).toBe(1);
  });

  it("formats a readable report", async () => {
    const report = await importLegacyLeague(storage, sampleCsvSource(), {
      now: NOW,
    });
    const text = formatMigrationReport(report);
    expect(text).toContain("applied");
    expect(text).toContain("seasons:");
    expect(text).toContain("CREST_UPLOAD_SKIPPED");
  });
});

describe("D1 and file migration sources", () => {
  it("streams legacy rows from a D1-compatible SQLite database", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE seasons (
        id INTEGER PRIMARY KEY, name TEXT, slug TEXT, start_date TEXT, end_date TEXT,
        is_current INTEGER, points_win INTEGER, points_draw INTEGER, points_loss INTEGER,
        tiebreakers TEXT, created_at TEXT, updated_at TEXT
      );
      CREATE TABLE teams (
        id INTEGER PRIMARY KEY, name TEXT, slug TEXT, short_name TEXT,
        home_venue_id INTEGER, notes TEXT, created_at TEXT, updated_at TEXT
      );
    `);
    db.prepare(
      `INSERT INTO seasons VALUES (1, '2026 Fall', '2026-fall', '2026-08-15', '2026-11-30', 1, 3, 1, 0, '["goal_difference"]', ?, ?)`,
    ).run(SOURCE_TIME, SOURCE_TIME);
    db.prepare(
      `INSERT INTO teams VALUES (1, 'Riverside', 'riverside', 'RIV', NULL, NULL, ?, ?)`,
    ).run(SOURCE_TIME, SOURCE_TIME);
    db.exec(`
      CREATE TABLE team_crests (
        team_id INTEGER PRIMARY KEY, mime_type TEXT, image BLOB, updated_at TEXT
      );
    `);
    db.prepare("INSERT INTO team_crests VALUES (1, 'image/png', ?, ?)").run(
      pngBytes(16, 16),
      SOURCE_TIME,
    );
    db.exec(
      "CREATE TABLE application_log (id INTEGER PRIMARY KEY, message TEXT)",
    );

    const adapter = {
      prepare(query: string) {
        const statement = db.prepare(query);
        const bound = (...values: unknown[]) => ({
          bind: (...next: unknown[]) => bound(...[...values, ...next]),
          all: async <T>() => ({
            results: statement.all(...(values as never[])) as T[],
          }),
        });
        return bound();
      },
    };

    const source = createD1LegacySource(adapter, { pageSize: 1 });
    expect(await source.open("application_log" as MigrationDataset)).toBeNull();
    expect(await source.open("venues")).toBeNull();
    const storage = createMemoryLeagueStorage();
    const report = await importLegacyLeague(storage, source, {
      now: NOW,
      uploadCrest: ({ teamId }) => ({
        mediaId: `media-${teamId}`,
        url: `/_emdash/api/media/file/team-${teamId}.png`,
      }),
    });
    expect(report.ok).toBe(true);
    expect(await storage.seasons.get("1")).toMatchObject({
      name: "2026 Fall",
      tiebreakers: '["goal_difference"]',
    });
    expect(await storage.teams.get("1")).toMatchObject({
      name: "Riverside",
      short_name: "RIV",
      crest_media_id: "media-1",
      crest_url: "/_emdash/api/media/file/team-1.png",
      crest_updated_at: SOURCE_TIME,
    });
    db.close();
  });

  it("streams CSV files from a directory and ignores missing files", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "llm-migration-"));
    try {
      await writeFile(
        path.join(directory, "venues.csv"),
        "id,name,slug,city\n1,Riverside Park,riverside-park,Springfield\n",
      );
      const storage = createMemoryLeagueStorage();
      const report = await importLegacyLeague(
        storage,
        createCsvDirectorySource(directory),
        { now: NOW },
      );
      expect(report.ok).toBe(true);
      expect(report.datasets.find((d) => d.dataset === "venues")).toMatchObject(
        {
          present: true,
          imported: 1,
        },
      );
      expect(report.datasets.find((d) => d.dataset === "teams")).toMatchObject({
        present: false,
      });
      expect(await storage.venues.get("1")).toMatchObject({
        city: "Springfield",
      });

      const explicit = createCsvFileSource({
        venues: path.join(directory, "venues.csv"),
      });
      const secondStorage = createMemoryLeagueStorage();
      const second = await importLegacyLeague(secondStorage, explicit, {
        now: NOW,
      });
      expect(second.ok).toBe(true);
      expect(await secondStorage.venues.get("1")).not.toBeNull();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
