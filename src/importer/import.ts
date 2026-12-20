import type { StorageCollection } from "emdash";
import {
  detectCrestDimensions,
  detectCrestMimeType,
  MAX_CREST_BYTES,
  MAX_CREST_DIMENSION,
  type CrestMimeType,
} from "../lib/crests";
import { isValidCountryCode, resolveCountryCode } from "../lib/countries";
import {
  isValidLatitude,
  isValidLongitude,
  parseCoordinateInput,
} from "../lib/geo";
import {
  DEFAULT_TIEBREAKERS,
  isAllowedPhotoUrl,
  isTiebreakerKey,
  isValidIsoDate,
  isValidSlug,
  MAX_TIEBREAKERS,
  normalizeLocalDateTime,
  parseShirtNumber,
} from "../lib/validation";
import {
  collectAll,
  getById,
  type LeagueStorage,
  type StorageWhereClause,
} from "../storage/league-storage";
import type {
  CompetitionDocument,
  MatchDocument,
  MatchEventDocument,
  MatchEventType,
  PlayerDocument,
  SeasonDocument,
  TeamDocument,
} from "../storage/schema";
import { createOverlayLeagueStorage } from "./overlay-storage";
import {
  MIGRATION_DATASETS,
  type ImportLeagueOptions,
  type LegacyDataSource,
  type MigrationDataset,
  type MigrationDatasetReport,
  type MigrationIssue,
  type MigrationReport,
} from "./types";

type CollectionName = keyof LeagueStorage;

const DATASET_COLLECTION: Record<
  Exclude<MigrationDataset, "team_crests">,
  CollectionName
> = {
  seasons: "seasons",
  venues: "venues",
  teams: "teams",
  players: "players",
  competitions: "competitions",
  competition_teams: "competition_memberships",
  squad_members: "squad_members",
  matches: "matches",
  match_live_state: "live_matches",
  player_match_stats: "player_match_stats",
  match_events: "match_events",
};

const REQUIRED_HEADERS: Record<MigrationDataset, readonly string[]> = {
  seasons: ["id", "name", "slug"],
  venues: ["id", "name", "slug"],
  teams: ["id", "name", "slug"],
  players: ["id", "first_name", "last_name", "slug"],
  competitions: ["id", "season_id", "name", "slug"],
  competition_teams: ["competition_id", "team_id"],
  squad_members: ["season_id", "team_id", "player_id"],
  matches: [
    "id",
    "competition_id",
    "home_team_id",
    "away_team_id",
    "kickoff_at",
    "status",
  ],
  match_live_state: ["match_id", "home_score", "away_score"],
  player_match_stats: ["match_id", "player_id", "team_id"],
  match_events: ["id", "match_id", "team_id", "event_type", "minute"],
  team_crests: ["team_id"],
};

const IMMEDIATE_WRITE_DATASETS = new Set<MigrationDataset>([
  "seasons",
  "venues",
  "teams",
  "players",
  "competitions",
  "squad_members",
]);

const WRITE_BATCH_SIZE = 100;

const MATCH_STATUSES = [
  "scheduled",
  "completed",
  "postponed",
  "cancelled",
] as const;

const EVENT_TYPES: MatchEventType[] = [
  "goal",
  "penalty_scored",
  "penalty_saved",
  "yellow_card",
  "red_card",
];

interface IssueDetail {
  code: string;
  message: string;
  field?: string;
}

interface RowContext {
  dataset: MigrationDataset;
  rowNumber: number;
  now: string;
  recordId?: string;
  errors: IssueDetail[];
  warnings: IssueDetail[];
  addError: (code: string, message: string, field?: string) => void;
  addWarning: (code: string, message: string, field?: string) => void;
}

interface MappedDocument {
  id: string;
  data: unknown;
  existing: unknown | null;
}

type RowMapper = (
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
) => Promise<MappedDocument | null>;

function createRowContext(
  dataset: MigrationDataset,
  rowNumber: number,
  now: string,
): RowContext {
  const context: RowContext = {
    dataset,
    rowNumber,
    now,
    errors: [],
    warnings: [],
    addError(code, message, field) {
      context.errors.push({ code, message, ...(field ? { field } : {}) });
    },
    addWarning(code, message, field) {
      context.warnings.push({ code, message, ...(field ? { field } : {}) });
    },
  };
  return context;
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

function optionalText(value: unknown): string | null {
  const text = textOf(value);
  return text.length > 0 ? text : null;
}

function hasColumn(row: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(row, key);
}

function integerOf(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function positiveIntegerOf(value: unknown): number | null {
  const parsed = integerOf(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function nonNegativeIntegerOf(value: unknown): number | null {
  const parsed = integerOf(value);
  return parsed !== null && parsed >= 0 ? parsed : null;
}

function requiredId(
  row: Record<string, unknown>,
  ctx: RowContext,
  label = "ID",
): number | null {
  const id = positiveIntegerOf(row.id);
  if (id === null) {
    ctx.addError("INVALID_ID", `${label} must be a positive integer.`, "id");
    return null;
  }
  ctx.recordId = String(id);
  return id;
}

function requiredText(
  row: Record<string, unknown>,
  key: string,
  label: string,
  maxLength: number,
  ctx: RowContext,
): string {
  const value = textOf(row[key]);
  if (!value) {
    ctx.addError("REQUIRED_FIELD", `${label} is required.`, key);
  } else if (value.length > maxLength) {
    ctx.addError(
      "INVALID_VALUE",
      `${label} must be ${maxLength} characters or fewer.`,
      key,
    );
  }
  return value;
}

function optionalShortName(
  row: Record<string, unknown>,
  ctx: RowContext,
): string | null {
  const value = optionalText(row.short_name);
  if (value && value.length > 12) {
    ctx.addError(
      "INVALID_VALUE",
      "Short name must be 12 characters or fewer.",
      "short_name",
    );
    return null;
  }
  return value;
}

function requiredSlug(row: Record<string, unknown>, ctx: RowContext): string {
  const slug = textOf(row.slug);
  if (!slug) {
    ctx.addError("REQUIRED_FIELD", "URL slug is required.", "slug");
  } else if (!isValidSlug(slug)) {
    ctx.addError(
      "INVALID_SLUG",
      "URL slug must use lowercase letters, numbers, and hyphens.",
      "slug",
    );
  }
  return slug;
}

function dateValue(
  row: Record<string, unknown>,
  key: string,
  label: string,
  ctx: RowContext,
): string | null {
  const value = optionalText(row[key]);
  if (value && !isValidIsoDate(value)) {
    ctx.addError("INVALID_DATE", `${label} must be a valid date.`, key);
    return null;
  }
  return value;
}

function flagValue(
  row: Record<string, unknown>,
  key: string,
  label: string,
  defaultValue: 0 | 1,
  ctx: RowContext,
): 0 | 1 {
  const raw = textOf(row[key]).toLowerCase();
  if (raw === "") {
    return defaultValue;
  }
  if (["1", "true", "yes", "on"].includes(raw)) {
    return 1;
  }
  if (["0", "false", "no", "off"].includes(raw)) {
    return 0;
  }
  ctx.addError(
    "INVALID_BOOLEAN",
    `${label} must be 0/1, true/false, or yes/no.`,
    key,
  );
  return defaultValue;
}

function optionalPositiveInteger(
  row: Record<string, unknown>,
  key: string,
  label: string,
  ctx: RowContext,
): number | null {
  if (textOf(row[key]) === "") {
    return null;
  }
  const parsed = positiveIntegerOf(row[key]);
  if (parsed === null) {
    ctx.addError(
      "INVALID_NUMBER",
      `${label} must be a positive integer or blank.`,
      key,
    );
  }
  return parsed;
}

function nonNegativeIntegerWithDefault(
  row: Record<string, unknown>,
  key: string,
  label: string,
  defaultValue: number,
  ctx: RowContext,
): number {
  if (textOf(row[key]) === "") {
    return defaultValue;
  }
  const parsed = nonNegativeIntegerOf(row[key]);
  if (parsed === null) {
    ctx.addError(
      "INVALID_NUMBER",
      `${label} must be a whole number of 0 or more.`,
      key,
    );
    return defaultValue;
  }
  return parsed;
}

function requiredNonNegativeInteger(
  row: Record<string, unknown>,
  key: string,
  label: string,
  ctx: RowContext,
): number | null {
  if (textOf(row[key]) === "") {
    ctx.addError("REQUIRED_FIELD", `${label} is required.`, key);
    return null;
  }
  const parsed = nonNegativeIntegerOf(row[key]);
  if (parsed === null) {
    ctx.addError(
      "INVALID_NUMBER",
      `${label} must be a whole number of 0 or more.`,
      key,
    );
    return null;
  }
  return parsed;
}

function parseTiebreakersRow(
  row: Record<string, unknown>,
  ctx: RowContext,
): string {
  const fallback = JSON.stringify(DEFAULT_TIEBREAKERS);
  const raw = row.tiebreakers;
  if (raw === null || raw === undefined || textOf(raw) === "") {
    return fallback;
  }
  let parsed: unknown;
  if (Array.isArray(raw)) {
    parsed = raw;
  } else {
    try {
      parsed = JSON.parse(textOf(raw));
    } catch {
      ctx.addError(
        "INVALID_TIEBREAKERS",
        "Tiebreakers must be a JSON array.",
        "tiebreakers",
      );
      return fallback;
    }
  }
  if (!Array.isArray(parsed)) {
    ctx.addError(
      "INVALID_TIEBREAKERS",
      "Tiebreakers must be a JSON array.",
      "tiebreakers",
    );
    return fallback;
  }
  const selected: string[] = [];
  const seen = new Set<string>();
  for (const entry of parsed) {
    if (entry === null || entry === undefined || entry === "") {
      continue;
    }
    if (typeof entry !== "string" || !isTiebreakerKey(entry)) {
      ctx.addError(
        "INVALID_TIEBREAKERS",
        `"${String(entry)}" is not a valid tiebreaker.`,
        "tiebreakers",
      );
      return fallback;
    }
    if (seen.has(entry)) {
      ctx.addError(
        "INVALID_TIEBREAKERS",
        `Tiebreaker "${entry}" is repeated.`,
        "tiebreakers",
      );
      return fallback;
    }
    seen.add(entry);
    selected.push(entry);
    if (selected.length > MAX_TIEBREAKERS) {
      ctx.addError(
        "INVALID_TIEBREAKERS",
        `Choose at most ${MAX_TIEBREAKERS} tiebreakers.`,
        "tiebreakers",
      );
      return fallback;
    }
  }
  return JSON.stringify(selected);
}

function timestamps(
  row: Record<string, unknown>,
  existing: { created_at?: unknown; updated_at?: unknown } | null,
  now: string,
): { created_at: string; updated_at: string } {
  const sourceCreated = optionalText(row.created_at);
  const sourceUpdated = optionalText(row.updated_at);
  const existingCreated =
    typeof existing?.created_at === "string" ? existing.created_at : null;
  const existingUpdated =
    typeof existing?.updated_at === "string" ? existing.updated_at : null;
  const created_at = sourceCreated ?? existingCreated ?? now;
  const updated_at = sourceUpdated ?? existingUpdated ?? created_at;
  return { created_at, updated_at };
}

async function assertUniqueSlug(
  collection: StorageCollection<unknown>,
  slug: string,
  currentId: string,
  label: string,
  ctx: RowContext,
): Promise<void> {
  const result = await collection.query({
    where: { slug } as StorageWhereClause,
    limit: 2,
  });
  if (result.items.some((item) => item.id !== currentId)) {
    ctx.addError(
      "DUPLICATE_SLUG",
      `A ${label} with URL slug "${slug}" already exists.`,
      "slug",
    );
  }
}

async function requireReference<T>(
  collection: StorageCollection<T>,
  id: number,
  label: string,
  field: string,
  ctx: RowContext,
): Promise<T | null> {
  const found = await getById(collection, id);
  if (!found) {
    ctx.addError("MISSING_REFERENCE", `${label} ${id} was not found.`, field);
    return null;
  }
  return found;
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => deepEqual(value, right[index]))
    );
  }
  if (
    typeof left === "object" &&
    left !== null &&
    typeof right === "object" &&
    right !== null
  ) {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const leftKeys = Object.keys(leftRecord);
    const rightKeys = Object.keys(rightRecord);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(rightRecord, key) &&
          deepEqual(leftRecord[key], rightRecord[key]),
      )
    );
  }
  return false;
}

async function mapSeason(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Season ID");
  if (id === null) return null;
  const existing = await getById(storage.seasons, id);
  const name = requiredText(row, "name", "Season name", 120, ctx);
  const slug = requiredSlug(row, ctx);
  const start_date = dateValue(row, "start_date", "Start date", ctx);
  const end_date = dateValue(row, "end_date", "End date", ctx);
  if (start_date && end_date && start_date > end_date) {
    ctx.addError(
      "INVALID_VALUE",
      "End date cannot be before the start date.",
      "end_date",
    );
  }
  const is_current = flagValue(row, "is_current", "Current season", 0, ctx);
  const points_win = nonNegativeIntegerWithDefault(
    row,
    "points_win",
    "Points for a win",
    3,
    ctx,
  );
  const points_draw = nonNegativeIntegerWithDefault(
    row,
    "points_draw",
    "Points for a draw",
    1,
    ctx,
  );
  const points_loss = nonNegativeIntegerWithDefault(
    row,
    "points_loss",
    "Points for a loss",
    0,
    ctx,
  );
  const tiebreakers = parseTiebreakersRow(row, ctx);
  if (slug && !ctx.errors.some((error) => error.field === "slug")) {
    await assertUniqueSlug(storage.seasons, slug, String(id), "season", ctx);
  }
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  const data: SeasonDocument = {
    id,
    name,
    slug,
    start_date,
    end_date,
    is_current,
    points_win,
    points_draw,
    points_loss,
    tiebreakers,
    ...stamps,
  };
  return { id: String(id), data, existing };
}

async function mapVenue(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Venue ID");
  if (id === null) return null;
  const existing = await getById(storage.venues, id);
  const name = requiredText(row, "name", "Venue name", 120, ctx);
  const slug = requiredSlug(row, ctx);
  const address_line1 = optionalText(row.address_line1);
  const address_line2 = optionalText(row.address_line2);
  if ((address_line1?.length ?? 0) > 160) {
    ctx.addError(
      "INVALID_VALUE",
      "Address line 1 must be 160 characters or fewer.",
      "address_line1",
    );
  }
  if ((address_line2?.length ?? 0) > 160) {
    ctx.addError(
      "INVALID_VALUE",
      "Address line 2 must be 160 characters or fewer.",
      "address_line2",
    );
  }
  let latitude: number | null = hasColumn(row, "latitude")
    ? null
    : (existing?.latitude ?? null);
  let longitude: number | null = hasColumn(row, "longitude")
    ? null
    : (existing?.longitude ?? null);
  if (hasColumn(row, "latitude") || hasColumn(row, "longitude")) {
    const latitudeInput = parseCoordinateInput(
      hasColumn(row, "latitude") ? row.latitude : (existing?.latitude ?? null),
    );
    const longitudeInput = parseCoordinateInput(
      hasColumn(row, "longitude")
        ? row.longitude
        : (existing?.longitude ?? null),
    );
    const bothEmpty =
      latitudeInput.valid &&
      longitudeInput.valid &&
      latitudeInput.value === null &&
      longitudeInput.value === null;
    const validPair =
      latitudeInput.valid &&
      longitudeInput.valid &&
      latitudeInput.value !== null &&
      longitudeInput.value !== null &&
      isValidLatitude(latitudeInput.value) &&
      isValidLongitude(longitudeInput.value);
    if (bothEmpty) {
      latitude = null;
      longitude = null;
    } else if (validPair) {
      latitude = latitudeInput.value;
      longitude = longitudeInput.value;
    } else {
      latitude = null;
      longitude = null;
      ctx.addWarning(
        "INVALID_COORDINATES",
        "Venue latitude/longitude must be a valid pair (latitude -90 to 90, longitude -180 to 180); cleared.",
        "latitude",
      );
    }
  }
  if (slug && !ctx.errors.some((error) => error.field === "slug")) {
    await assertUniqueSlug(storage.venues, slug, String(id), "venue", ctx);
  }
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  return {
    id: String(id),
    existing,
    data: {
      id,
      name,
      slug,
      address_line1,
      address_line2,
      city: optionalText(row.city),
      region: optionalText(row.region),
      postal_code: optionalText(row.postal_code),
      country: optionalText(row.country),
      notes: optionalText(row.notes),
      latitude,
      longitude,
      ...stamps,
    },
  };
}

async function mapTeam(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Team ID");
  if (id === null) return null;
  const existing = await getById(storage.teams, id);
  const name = requiredText(row, "name", "Team name", 120, ctx);
  const slug = requiredSlug(row, ctx);
  const short_name = optionalShortName(row, ctx);
  const home_venue_id = optionalPositiveInteger(
    row,
    "home_venue_id",
    "Home venue ID",
    ctx,
  );
  if (home_venue_id !== null) {
    await requireReference(
      storage.venues,
      home_venue_id,
      "Home venue",
      "home_venue_id",
      ctx,
    );
  }
  const notes = optionalText(row.notes);

  const hasCrestColumns = [
    "crest_media_id",
    "crest_url",
    "crest_updated_at",
  ].some((key) => hasColumn(row, key));
  let crest_media_id: string | null;
  let crest_url: string | null;
  let crest_updated_at: string | null;
  if (hasCrestColumns) {
    crest_media_id = optionalText(row.crest_media_id);
    crest_url = optionalText(row.crest_url);
    if (crest_url && !isAllowedPhotoUrl(crest_url)) {
      ctx.addWarning(
        "INVALID_CREST_URL",
        "Team crest URL is not a site-relative path or http(s) URL; cleared.",
        "crest_url",
      );
      crest_url = null;
    }
    crest_updated_at =
      crest_media_id || crest_url
        ? (optionalText(row.crest_updated_at) ??
          existing?.crest_updated_at ??
          ctx.now)
        : null;
  } else {
    crest_media_id = existing?.crest_media_id ?? null;
    crest_url = existing?.crest_url ?? null;
    crest_updated_at = existing?.crest_updated_at ?? null;
  }

  if (slug && !ctx.errors.some((error) => error.field === "slug")) {
    await assertUniqueSlug(storage.teams, slug, String(id), "team", ctx);
  }
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  const data: TeamDocument = {
    id,
    name,
    slug,
    short_name,
    home_venue_id,
    notes,
    crest_media_id,
    crest_url,
    crest_updated_at,
    ...stamps,
  };
  return { id: String(id), data, existing };
}

async function mapPlayer(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Player ID");
  if (id === null) return null;
  const existing = await getById(storage.players, id);
  const first_name = requiredText(row, "first_name", "First name", 80, ctx);
  const last_name = requiredText(row, "last_name", "Last name", 80, ctx);
  const display_name = optionalText(row.display_name);
  const slug = requiredSlug(row, ctx);
  const positionRaw = textOf(row.position);
  if (positionRaw && !["GK", "DF", "MF", "FW"].includes(positionRaw)) {
    ctx.addError(
      "INVALID_VALUE",
      "Position must be GK, DF, MF, or FW.",
      "position",
    );
  }
  const photo_consent = flagValue(
    row,
    "photo_consent",
    "Photo consent",
    0,
    ctx,
  );
  let nationality: string | null = hasColumn(row, "nationality")
    ? null
    : (existing?.nationality ?? null);
  const nationalityRaw = optionalText(row.nationality);
  if (nationalityRaw) {
    const code = resolveCountryCode(nationalityRaw);
    if (isValidCountryCode(code)) {
      nationality = code;
    } else {
      ctx.addWarning(
        "INVALID_NATIONALITY",
        `Nationality "${nationalityRaw}" is not recognized; cleared.`,
        "nationality",
      );
    }
  }
  let photo_url = optionalText(row.photo_url);
  const photo_media_id = hasColumn(row, "photo_media_id")
    ? optionalText(row.photo_media_id)
    : (existing?.photo_media_id ?? null);
  if (photo_url && photo_consent !== 1) {
    ctx.addWarning(
      "PHOTO_CONSENT_MISSING",
      "Photo URL was cleared because photo consent is not confirmed.",
      "photo_url",
    );
    photo_url = null;
  } else if (photo_url && !isAllowedPhotoUrl(photo_url)) {
    ctx.addWarning(
      "INVALID_PHOTO_URL",
      "Photo URL is not a site-relative path or http(s) URL; cleared.",
      "photo_url",
    );
    photo_url = null;
  }
  const bio = optionalText(row.bio);
  const is_active = flagValue(row, "is_active", "Active status", 1, ctx);
  if (slug && !ctx.errors.some((error) => error.field === "slug")) {
    await assertUniqueSlug(storage.players, slug, String(id), "player", ctx);
  }
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  const data: PlayerDocument = {
    id,
    first_name,
    last_name,
    display_name,
    slug,
    position: positionRaw ? (positionRaw as PlayerDocument["position"]) : null,
    nationality,
    photo_url,
    photo_media_id,
    photo_consent,
    bio,
    is_active,
    ...stamps,
  };
  return { id: String(id), data, existing };
}

async function mapCompetition(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Competition ID");
  if (id === null) return null;
  const existing = await getById(storage.competitions, id);
  const season_id = optionalPositiveInteger(row, "season_id", "Season ID", ctx);
  if (season_id === null && !ctx.errors.some((e) => e.field === "season_id")) {
    ctx.addError("REQUIRED_FIELD", "Season ID is required.", "season_id");
  }
  if (season_id !== null) {
    await requireReference(
      storage.seasons,
      season_id,
      "Season",
      "season_id",
      ctx,
    );
  }
  const name = requiredText(row, "name", "Competition name", 120, ctx);
  const slug = requiredSlug(row, ctx);
  const kindRaw = textOf(row.kind).toLowerCase() || "league";
  if (!["league", "cup", "friendly"].includes(kindRaw)) {
    ctx.addError(
      "INVALID_VALUE",
      "Competition type must be league, cup, or friendly.",
      "kind",
    );
  }
  const display_order = nonNegativeIntegerWithDefault(
    row,
    "display_order",
    "Display order",
    0,
    ctx,
  );
  const description = optionalText(row.description);

  if (
    season_id !== null &&
    !ctx.errors.some((error) => error.field === "season_id")
  ) {
    const seasonCompetitions = await collectAll(storage.competitions, {
      where: { season_id } as StorageWhereClause,
    });
    const currentId = String(id);
    if (
      slug &&
      seasonCompetitions.some(
        (item) => item.id !== currentId && item.data.slug === slug,
      )
    ) {
      ctx.addError(
        "DUPLICATE_SLUG",
        `This season already has a competition with URL slug "${slug}".`,
        "slug",
      );
    }
    if (
      name &&
      seasonCompetitions.some(
        (item) => item.id !== currentId && item.data.name === name,
      )
    ) {
      ctx.addError(
        "DUPLICATE_NAME",
        `This season already has a competition named "${name}".`,
        "name",
      );
    }
  }
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  const data: CompetitionDocument = {
    id,
    season_id: season_id!,
    name,
    slug,
    kind: kindRaw as CompetitionDocument["kind"],
    description,
    display_order,
    ...stamps,
  };
  return { id: String(id), data, existing };
}

async function mapCompetitionMembership(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const competition_id = optionalPositiveInteger(
    row,
    "competition_id",
    "Competition ID",
    ctx,
  );
  const team_id = optionalPositiveInteger(row, "team_id", "Team ID", ctx);
  if (
    competition_id === null &&
    !ctx.errors.some((error) => error.field === "competition_id")
  ) {
    ctx.addError(
      "REQUIRED_FIELD",
      "Competition ID is required.",
      "competition_id",
    );
  }
  if (
    team_id === null &&
    !ctx.errors.some((error) => error.field === "team_id")
  ) {
    ctx.addError("REQUIRED_FIELD", "Team ID is required.", "team_id");
  }
  if (competition_id === null || team_id === null) return null;
  const id = `${competition_id}:${team_id}`;
  ctx.recordId = id;
  const existing = await getById(storage.competition_memberships, id);
  await Promise.all([
    requireReference(
      storage.competitions,
      competition_id,
      "Competition",
      "competition_id",
      ctx,
    ),
    requireReference(storage.teams, team_id, "Team", "team_id", ctx),
  ]);
  if (ctx.errors.length > 0) return null;
  const created_at =
    optionalText(row.created_at) ?? existing?.created_at ?? ctx.now;
  return {
    id,
    existing,
    data: {
      competition_id,
      team_id,
      created_at,
    },
  };
}

async function mapSquadMember(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const season_id = optionalPositiveInteger(row, "season_id", "Season ID", ctx);
  const team_id = optionalPositiveInteger(row, "team_id", "Team ID", ctx);
  const player_id = optionalPositiveInteger(row, "player_id", "Player ID", ctx);
  if (season_id === null && !ctx.errors.some((e) => e.field === "season_id")) {
    ctx.addError("REQUIRED_FIELD", "Season ID is required.", "season_id");
  }
  if (team_id === null && !ctx.errors.some((e) => e.field === "team_id")) {
    ctx.addError("REQUIRED_FIELD", "Team ID is required.", "team_id");
  }
  if (player_id === null && !ctx.errors.some((e) => e.field === "player_id")) {
    ctx.addError("REQUIRED_FIELD", "Player ID is required.", "player_id");
  }
  if (season_id === null || team_id === null || player_id === null) {
    return null;
  }
  const id = `${season_id}:${team_id}:${player_id}`;
  ctx.recordId = id;
  const existing = await getById(storage.squad_members, id);
  const parsedShirt = parseShirtNumber(row.shirt_number);
  if (!parsedShirt.valid) {
    ctx.addError(
      "INVALID_SHIRT_NUMBER",
      "Shirt number must be 0, 00, or 1-99, or blank.",
      "shirt_number",
    );
  }
  const shirt_number = parsedShirt.valid ? parsedShirt.value : null;
  const shirt_key =
    shirt_number === null ? null : `${season_id}:${team_id}:${shirt_number}`;
  await Promise.all([
    requireReference(storage.seasons, season_id, "Season", "season_id", ctx),
    requireReference(storage.teams, team_id, "Team", "team_id", ctx),
    requireReference(storage.players, player_id, "Player", "player_id", ctx),
  ]);
  if (shirt_key !== null) {
    const result = await storage.squad_members.query({
      where: { shirt_key } as StorageWhereClause,
      limit: 2,
    });
    if (result.items.some((item) => item.id !== id)) {
      ctx.addError(
        "DUPLICATE_SHIRT",
        `Shirt number ${shirt_number} is already assigned on this team for the season.`,
        "shirt_number",
      );
    }
  }
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  return {
    id,
    existing,
    data: {
      season_id,
      team_id,
      player_id,
      shirt_number,
      shirt_key,
      ...stamps,
    },
  };
}

async function mapMatch(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Match ID");
  if (id === null) return null;
  const existing = await getById(storage.matches, id);
  const competition_id = optionalPositiveInteger(
    row,
    "competition_id",
    "Competition ID",
    ctx,
  );
  if (
    competition_id === null &&
    !ctx.errors.some((e) => e.field === "competition_id")
  ) {
    ctx.addError(
      "REQUIRED_FIELD",
      "Competition ID is required.",
      "competition_id",
    );
  }
  const competition =
    competition_id !== null
      ? await requireReference(
          storage.competitions,
          competition_id,
          "Competition",
          "competition_id",
          ctx,
        )
      : null;
  const matchweek = optionalPositiveInteger(row, "matchweek", "Matchweek", ctx);
  const home_team_id = optionalPositiveInteger(
    row,
    "home_team_id",
    "Home team ID",
    ctx,
  );
  const away_team_id = optionalPositiveInteger(
    row,
    "away_team_id",
    "Away team ID",
    ctx,
  );
  if (
    home_team_id === null &&
    !ctx.errors.some((e) => e.field === "home_team_id")
  ) {
    ctx.addError("REQUIRED_FIELD", "Home team ID is required.", "home_team_id");
  }
  if (
    away_team_id === null &&
    !ctx.errors.some((e) => e.field === "away_team_id")
  ) {
    ctx.addError("REQUIRED_FIELD", "Away team ID is required.", "away_team_id");
  }
  if (
    home_team_id !== null &&
    away_team_id !== null &&
    home_team_id === away_team_id
  ) {
    ctx.addError(
      "INVALID_VALUE",
      "Home and away teams must be different.",
      "away_team_id",
    );
  }
  if (home_team_id !== null) {
    await requireReference(
      storage.teams,
      home_team_id,
      "Home team",
      "home_team_id",
      ctx,
    );
  }
  if (away_team_id !== null) {
    await requireReference(
      storage.teams,
      away_team_id,
      "Away team",
      "away_team_id",
      ctx,
    );
  }
  const venue_id = optionalPositiveInteger(row, "venue_id", "Venue ID", ctx);
  if (venue_id !== null) {
    await requireReference(storage.venues, venue_id, "Venue", "venue_id", ctx);
  }
  const kickoffRaw = textOf(row.kickoff_at);
  const kickoff_at = normalizeLocalDateTime(kickoffRaw);
  if (!kickoff_at) {
    ctx.addError(
      "INVALID_DATETIME",
      "Kickoff must be a valid local date and time.",
      "kickoff_at",
    );
  }
  const statusRaw = textOf(row.status).toLowerCase() || "scheduled";
  if (!MATCH_STATUSES.includes(statusRaw as (typeof MATCH_STATUSES)[number])) {
    ctx.addError(
      "INVALID_VALUE",
      "Match status must be scheduled, completed, postponed, or cancelled.",
      "status",
    );
  }
  const status = statusRaw as MatchDocument["status"];
  let home_score: number | null = null;
  let away_score: number | null = null;
  if (status === "completed") {
    home_score = requiredNonNegativeInteger(
      row,
      "home_score",
      "Home score",
      ctx,
    );
    away_score = requiredNonNegativeInteger(
      row,
      "away_score",
      "Away score",
      ctx,
    );
  } else if (textOf(row.home_score) !== "" || textOf(row.away_score) !== "") {
    ctx.addWarning(
      "SCORES_DROPPED",
      "Scores were cleared because the match is not completed.",
      "home_score",
    );
  }

  if (
    competition &&
    hasColumn(row, "season_id") &&
    textOf(row.season_id) !== ""
  ) {
    const rowSeasonId = positiveIntegerOf(row.season_id);
    if (rowSeasonId === null) {
      ctx.addWarning(
        "SEASON_MISMATCH",
        "Invalid season_id column was ignored; season derived from competition.",
        "season_id",
      );
    } else if (rowSeasonId !== competition.season_id) {
      ctx.addWarning(
        "SEASON_MISMATCH",
        `Season ${rowSeasonId} differs from competition season ${competition.season_id}; competition season was used.`,
        "season_id",
      );
    }
  }

  if (ctx.errors.length > 0 || !competition || !kickoff_at) return null;
  const stamps = timestamps(row, existing, ctx.now);
  const data: MatchDocument = {
    id,
    competition_id: competition_id!,
    season_id: competition.season_id,
    matchweek,
    home_team_id: home_team_id!,
    away_team_id: away_team_id!,
    venue_id,
    kickoff_at,
    status,
    home_score,
    away_score,
    notes: optionalText(row.notes),
    ...stamps,
  };
  return { id: String(id), data, existing };
}

async function mapLiveMatch(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const match_id = optionalPositiveInteger(row, "match_id", "Match ID", ctx);
  if (match_id === null) {
    if (!ctx.errors.some((e) => e.field === "match_id")) {
      ctx.addError("REQUIRED_FIELD", "Match ID is required.", "match_id");
    }
    return null;
  }
  ctx.recordId = String(match_id);
  const existing = await getById(storage.live_matches, match_id);
  const match = await requireReference(
    storage.matches,
    match_id,
    "Match",
    "match_id",
    ctx,
  );
  const home_score = nonNegativeIntegerWithDefault(
    row,
    "home_score",
    "Home score",
    0,
    ctx,
  );
  const away_score = nonNegativeIntegerWithDefault(
    row,
    "away_score",
    "Away score",
    0,
    ctx,
  );
  if (match && match.status !== "scheduled") {
    ctx.addWarning(
      "LIVE_MATCH_SKIPPED",
      `Live state was skipped because match ${match_id} is ${match.status}.`,
      "match_id",
    );
    return null;
  }
  if (ctx.errors.length > 0) return null;
  const started_at =
    optionalText(row.started_at) ?? existing?.started_at ?? ctx.now;
  const updated_at =
    optionalText(row.updated_at) ?? existing?.updated_at ?? started_at;
  return {
    id: String(match_id),
    existing,
    data: {
      match_id,
      home_score,
      away_score,
      started_at,
      updated_at,
    },
  };
}

async function mapPlayerMatchStat(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const match_id = optionalPositiveInteger(row, "match_id", "Match ID", ctx);
  const player_id = optionalPositiveInteger(row, "player_id", "Player ID", ctx);
  const team_id = optionalPositiveInteger(row, "team_id", "Team ID", ctx);
  if (match_id === null && !ctx.errors.some((e) => e.field === "match_id")) {
    ctx.addError("REQUIRED_FIELD", "Match ID is required.", "match_id");
  }
  if (player_id === null && !ctx.errors.some((e) => e.field === "player_id")) {
    ctx.addError("REQUIRED_FIELD", "Player ID is required.", "player_id");
  }
  if (team_id === null && !ctx.errors.some((e) => e.field === "team_id")) {
    ctx.addError("REQUIRED_FIELD", "Team ID is required.", "team_id");
  }
  if (match_id === null || player_id === null || team_id === null) return null;
  const id = `${match_id}:${player_id}`;
  ctx.recordId = id;
  const existing = await getById(storage.player_match_stats, id);
  const [match] = await Promise.all([
    requireReference(storage.matches, match_id, "Match", "match_id", ctx),
    requireReference(storage.players, player_id, "Player", "player_id", ctx),
    requireReference(storage.teams, team_id, "Team", "team_id", ctx),
  ]);
  if (match) {
    if (match.home_team_id !== team_id && match.away_team_id !== team_id) {
      ctx.addError(
        "INVALID_VALUE",
        "Team must be one of the teams playing in this match.",
        "team_id",
      );
    }
    if (match.status !== "completed") {
      const live = await getById(storage.live_matches, match_id);
      if (!live) {
        ctx.addError(
          "INVALID_MATCH_STATUS",
          "Box scores can only be recorded for completed or live matches.",
          "match_id",
        );
      }
    }
  }
  const started = flagValue(row, "started", "Started", 0, ctx);
  const clean_sheet = flagValue(row, "clean_sheet", "Clean sheet", 0, ctx);
  const minutes_played = nonNegativeIntegerWithDefault(
    row,
    "minutes_played",
    "Minutes played",
    0,
    ctx,
  );
  const goals = nonNegativeIntegerWithDefault(row, "goals", "Goals", 0, ctx);
  const assists = nonNegativeIntegerWithDefault(
    row,
    "assists",
    "Assists",
    0,
    ctx,
  );
  const yellow_cards = nonNegativeIntegerWithDefault(
    row,
    "yellow_cards",
    "Yellow cards",
    0,
    ctx,
  );
  const red_cards = nonNegativeIntegerWithDefault(
    row,
    "red_cards",
    "Red cards",
    0,
    ctx,
  );
  const goals_conceded = nonNegativeIntegerWithDefault(
    row,
    "goals_conceded",
    "Goals conceded",
    0,
    ctx,
  );
  if (ctx.errors.length > 0) return null;
  const stamps = timestamps(row, existing, ctx.now);
  return {
    id,
    existing,
    data: {
      match_id,
      player_id,
      team_id,
      started,
      minutes_played,
      goals,
      assists,
      yellow_cards,
      red_cards,
      clean_sheet,
      goals_conceded,
      ...stamps,
    },
  };
}

async function mapMatchEvent(
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  const id = requiredId(row, ctx, "Event ID");
  if (id === null) return null;
  const existing = await getById(storage.match_events, id);
  const match_id = optionalPositiveInteger(row, "match_id", "Match ID", ctx);
  const team_id = optionalPositiveInteger(row, "team_id", "Team ID", ctx);
  if (match_id === null && !ctx.errors.some((e) => e.field === "match_id")) {
    ctx.addError("REQUIRED_FIELD", "Match ID is required.", "match_id");
  }
  if (team_id === null && !ctx.errors.some((e) => e.field === "team_id")) {
    ctx.addError("REQUIRED_FIELD", "Team ID is required.", "team_id");
  }
  const match =
    match_id !== null
      ? await requireReference(
          storage.matches,
          match_id,
          "Match",
          "match_id",
          ctx,
        )
      : null;
  if (
    match &&
    team_id !== null &&
    match.home_team_id !== team_id &&
    match.away_team_id !== team_id
  ) {
    ctx.addError(
      "INVALID_VALUE",
      "Team must be one of the teams playing in this match.",
      "team_id",
    );
  }
  const player_id = optionalPositiveInteger(row, "player_id", "Player ID", ctx);
  if (player_id !== null) {
    await requireReference(
      storage.players,
      player_id,
      "Player",
      "player_id",
      ctx,
    );
  }
  let related_player_id = optionalPositiveInteger(
    row,
    "related_player_id",
    "Assist provider ID",
    ctx,
  );
  const event_type_raw = textOf(row.event_type).toLowerCase();
  if (!EVENT_TYPES.includes(event_type_raw as MatchEventType)) {
    ctx.addError(
      "INVALID_VALUE",
      "Event type must be goal, penalty_scored, penalty_saved, yellow_card, or red_card.",
      "event_type",
    );
  }
  const event_type = event_type_raw as MatchEventType;
  if (
    related_player_id !== null &&
    player_id !== null &&
    related_player_id === player_id
  ) {
    ctx.addError(
      "INVALID_VALUE",
      "The scorer and assist provider must be different players.",
      "related_player_id",
    );
  }
  if (
    related_player_id !== null &&
    !["goal", "penalty_scored"].includes(event_type)
  ) {
    ctx.addWarning(
      "ASSIST_CLEARED",
      "Assist provider was cleared because the event is not a goal or penalty scored.",
      "related_player_id",
    );
    related_player_id = null;
  }
  if (related_player_id !== null) {
    await requireReference(
      storage.players,
      related_player_id,
      "Assist provider",
      "related_player_id",
      ctx,
    );
  }
  const minute = requiredNonNegativeInteger(row, "minute", "Minute", ctx);
  if (minute !== null && minute > 150) {
    ctx.addError(
      "INVALID_VALUE",
      "Minute must be between 0 and 150.",
      "minute",
    );
  }
  const stoppage_minute = nonNegativeIntegerWithDefault(
    row,
    "stoppage_minute",
    "Stoppage time",
    0,
    ctx,
  );
  if (stoppage_minute > 30) {
    ctx.addError(
      "INVALID_VALUE",
      "Stoppage time must be between 0 and 30.",
      "stoppage_minute",
    );
  }
  const reason = hasColumn(row, "reason")
    ? optionalText(row.reason)
    : (existing?.reason ?? null);
  let related_event_id: number | null;
  if (hasColumn(row, "related_event_id")) {
    related_event_id = optionalPositiveInteger(
      row,
      "related_event_id",
      "Related event ID",
      ctx,
    );
  } else {
    related_event_id = existing?.related_event_id ?? null;
  }
  if (ctx.errors.length > 0 || !match || minute === null) return null;
  const created_at =
    optionalText(row.created_at) ?? existing?.created_at ?? ctx.now;
  const data: MatchEventDocument = {
    id,
    match_id: match_id!,
    team_id: team_id!,
    player_id,
    related_player_id,
    event_type,
    minute,
    stoppage_minute,
    reason,
    related_event_id,
    created_at,
  };
  return { id: String(id), data, existing };
}

async function mapDocument(
  dataset: Exclude<MigrationDataset, "team_crests">,
  row: Record<string, unknown>,
  ctx: RowContext,
  storage: LeagueStorage,
): Promise<MappedDocument | null> {
  switch (dataset) {
    case "seasons":
      return mapSeason(row, ctx, storage);
    case "venues":
      return mapVenue(row, ctx, storage);
    case "teams":
      return mapTeam(row, ctx, storage);
    case "players":
      return mapPlayer(row, ctx, storage);
    case "competitions":
      return mapCompetition(row, ctx, storage);
    case "competition_teams":
      return mapCompetitionMembership(row, ctx, storage);
    case "squad_members":
      return mapSquadMember(row, ctx, storage);
    case "matches":
      return mapMatch(row, ctx, storage);
    case "match_live_state":
      return mapLiveMatch(row, ctx, storage);
    case "player_match_stats":
      return mapPlayerMatchStat(row, ctx, storage);
    case "match_events":
      return mapMatchEvent(row, ctx, storage);
  }
}

function decodeBase64(value: string): Uint8Array | null {
  const cleaned = value.replace(/\s+/g, "");
  if (!cleaned) {
    return null;
  }
  try {
    const binary = globalThis.atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

function toImageBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) {
    return new Uint8Array(value);
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  if (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === "number")
  ) {
    return Uint8Array.from(value as number[]);
  }
  if (typeof value === "string") {
    return decodeBase64(value);
  }
  return null;
}

function validateHeaders(
  dataset: MigrationDataset,
  headers: readonly string[],
): string | null {
  const normalized = new Set(
    headers.map((header) => header.trim().toLowerCase()),
  );
  const missing = REQUIRED_HEADERS[dataset].filter(
    (header) => !normalized.has(header),
  );
  if (missing.length > 0) {
    return `Missing required column${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`;
  }
  if (
    dataset === "team_crests" &&
    !normalized.has("image_base64") &&
    !normalized.has("image")
  ) {
    return "Missing required column: image_base64 or image.";
  }
  return null;
}

async function closeReader(reader: {
  records: AsyncIterable<unknown>;
}): Promise<void> {
  const iterator = reader.records[Symbol.asyncIterator]();
  try {
    await iterator.return?.();
  } catch {
    // Ignore errors while releasing an unused source.
  }
}

function formatIssue(issue: MigrationIssue): string {
  const locationParts: string[] = [issue.dataset];
  if (issue.row !== undefined) {
    locationParts.push(`row ${issue.row}`);
  }
  if (issue.recordId !== undefined) {
    locationParts.push(`record ${issue.recordId}`);
  }
  if (issue.field !== undefined) {
    locationParts.push(`field ${issue.field}`);
  }
  return `[${issue.level}] ${locationParts.join(" · ")} (${issue.code}): ${issue.message}`;
}

/**
 * Render a migration report as human-readable text suitable for CI logs or a
 * terminal summary.
 */
export function formatMigrationReport(report: MigrationReport): string {
  const lines: string[] = [];
  lines.push(
    `Migration report (${report.dryRun ? "dry run" : "applied"}) — ${report.ok ? "OK" : "FAILED"}`,
  );
  lines.push(
    `Totals: ${report.totals.total} rows, ${report.totals.imported} imported, ${report.totals.updated} updated, ${report.totals.unchanged} unchanged, ${report.totals.skipped} skipped, ${report.totals.warnings} warnings, ${report.totals.errors} errors`,
  );
  for (const dataset of report.datasets) {
    if (!dataset.present) continue;
    lines.push(
      `- ${dataset.dataset}: total ${dataset.total}, imported ${dataset.imported}, updated ${dataset.updated}, unchanged ${dataset.unchanged}, skipped ${dataset.skipped}, warnings ${dataset.warnings}`,
    );
  }
  if (report.issues.length > 0) {
    lines.push("Issues:");
    for (const issue of report.issues) {
      lines.push(`  ${formatIssue(issue)}`);
    }
  }
  return lines.join("\n");
}

/**
 * Stream a legacy Lower League Manager dataset into the plugin's EmDash
 * storage collections. Datasets are processed reference-first; destination
 * documents are upserted by stable numeric/composite ID, so re-running the
 * same source reports unchanged rows and applies only differences.
 */
export async function importLegacyLeague(
  storage: LeagueStorage,
  source: LegacyDataSource,
  options: ImportLeagueOptions = {},
): Promise<MigrationReport> {
  const now = options.now ?? new Date().toISOString();
  const dryRun = options.dryRun === true;
  const workingStorage = dryRun ? createOverlayLeagueStorage(storage) : storage;
  const issues: MigrationIssue[] = [];
  const datasetReports = new Map<MigrationDataset, MigrationDatasetReport>();

  for (const dataset of MIGRATION_DATASETS) {
    datasetReports.set(dataset, {
      dataset,
      present: false,
      total: 0,
      imported: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
      warnings: 0,
    });
  }

  const pushIssue = (
    dataset: MigrationDataset,
    level: "error" | "warning",
    code: string,
    message: string,
    extra: { row?: number; recordId?: string; field?: string } = {},
  ) => {
    const issue: MigrationIssue = {
      level,
      dataset,
      code,
      message,
      ...extra,
    };
    issues.push(issue);
    if (level === "warning") {
      datasetReports.get(dataset)!.warnings += 1;
    }
  };

  const emitRowIssues = (
    dataset: MigrationDataset,
    rowNumber: number,
    ctx: RowContext,
  ) => {
    for (const warning of ctx.warnings) {
      pushIssue(dataset, "warning", warning.code, warning.message, {
        row: rowNumber,
        recordId: ctx.recordId,
        field: warning.field,
      });
    }
    for (const error of ctx.errors) {
      pushIssue(dataset, "error", error.code, error.message, {
        row: rowNumber,
        recordId: ctx.recordId,
        field: error.field,
      });
    }
  };

  async function processCollection(
    dataset: Exclude<MigrationDataset, "team_crests">,
  ): Promise<void> {
    const report = datasetReports.get(dataset)!;
    let reader;
    try {
      reader = await source.open(dataset);
    } catch (error) {
      report.present = true;
      pushIssue(
        dataset,
        "error",
        "SOURCE_ERROR",
        `Could not open source: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    if (!reader) return;
    report.present = true;

    if (reader.headers) {
      const headerError = validateHeaders(dataset, reader.headers);
      if (headerError) {
        pushIssue(dataset, "error", "HEADER_MISSING", headerError);
        await closeReader(reader);
        return;
      }
    }

    const collectionName = DATASET_COLLECTION[dataset];
    const collection = workingStorage[
      collectionName
    ] as unknown as StorageCollection<unknown>;
    const immediate = IMMEDIATE_WRITE_DATASETS.has(dataset);
    const seenIds = new Set<string>();
    let currentSeasonId: number | null = null;
    let rowIndex = 0;
    const pending: Array<{
      id: string;
      data: unknown;
      status: "imported" | "updated";
    }> = [];

    const flush = async () => {
      if (pending.length === 0) return;
      const batch = pending.splice(0, pending.length);
      try {
        await collection.putMany(
          batch.map((item) => ({ id: item.id, data: item.data })),
        );
        for (const item of batch) {
          report[item.status] += 1;
        }
      } catch {
        for (const item of batch) {
          try {
            await collection.put(item.id, item.data);
            report[item.status] += 1;
          } catch (error) {
            report.skipped += 1;
            pushIssue(
              dataset,
              "error",
              "WRITE_FAILED",
              `Could not write record ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
              { recordId: item.id },
            );
          }
        }
      }
    };

    try {
      for await (const record of reader.records) {
        rowIndex += 1;
        const rowNumber = record.rowNumber ?? rowIndex;
        report.total += 1;
        if (record.error) {
          report.skipped += 1;
          pushIssue(dataset, "error", "CSV_ROW_MALFORMED", record.error, {
            row: rowNumber,
          });
          continue;
        }

        const ctx = createRowContext(dataset, rowNumber, now);
        let mapped: MappedDocument | null = null;
        try {
          mapped = await mapDocument(
            dataset as Exclude<MigrationDataset, "team_crests">,
            record.values,
            ctx,
            workingStorage,
          );
        } catch (error) {
          ctx.addError(
            "ROW_FAILED",
            error instanceof Error ? error.message : String(error),
          );
        }

        if (
          dataset === "seasons" &&
          mapped &&
          ctx.errors.length === 0 &&
          (mapped.data as SeasonDocument).is_current === 1
        ) {
          if (currentSeasonId !== null) {
            ctx.addWarning(
              "CURRENT_SEASON_DUPLICATE",
              "Only one season can be current; this season was imported with is_current=0.",
              "is_current",
            );
            mapped.data = {
              ...(mapped.data as SeasonDocument),
              is_current: 0,
            };
          } else {
            currentSeasonId = Number(mapped.id);
          }
        }

        emitRowIssues(dataset, rowNumber, ctx);
        if (!mapped || ctx.errors.length > 0) {
          if (!mapped && ctx.errors.length === 0 && ctx.warnings.length === 0) {
            pushIssue(
              dataset,
              "error",
              "ROW_INVALID",
              "The row could not be imported.",
              { row: rowNumber },
            );
          }
          report.skipped += 1;
          continue;
        }
        if (seenIds.has(mapped.id)) {
          report.skipped += 1;
          pushIssue(
            dataset,
            "error",
            "DUPLICATE_ID",
            `Record ${mapped.id} appears more than once in this dataset.`,
            { row: rowNumber, recordId: mapped.id },
          );
          continue;
        }
        seenIds.add(mapped.id);

        if (mapped.existing === null) {
          pending.push({
            id: mapped.id,
            data: mapped.data,
            status: "imported",
          });
        } else if (deepEqual(mapped.existing, mapped.data)) {
          report.unchanged += 1;
          continue;
        } else {
          pending.push({
            id: mapped.id,
            data: mapped.data,
            status: "updated",
          });
        }
        if (immediate || pending.length >= WRITE_BATCH_SIZE) {
          await flush();
        }
      }
    } catch (error) {
      pushIssue(
        dataset,
        "error",
        "SOURCE_ERROR",
        `Failed while reading source: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    await flush();

    if (dataset === "seasons" && currentSeasonId !== null) {
      const current = await getById(workingStorage.seasons, currentSeasonId);
      if (current?.is_current === 1) {
        const allCurrent = await collectAll(workingStorage.seasons, {
          where: { is_current: 1 } as StorageWhereClause,
        });
        for (const item of allCurrent) {
          if (item.id === String(currentSeasonId)) continue;
          await workingStorage.seasons.put(item.id, {
            ...item.data,
            is_current: 0,
            updated_at: now,
          });
          pushIssue(
            dataset,
            "warning",
            "CURRENT_SEASON_REPLACED",
            `Season ${item.data.id} was changed to is_current=0 because season ${currentSeasonId} is now current.`,
            { recordId: item.id, field: "is_current" },
          );
        }
      }
    }
  }

  async function processCrests(): Promise<void> {
    const dataset: MigrationDataset = "team_crests";
    const report = datasetReports.get(dataset)!;
    let reader;
    try {
      reader = await source.open(dataset);
    } catch (error) {
      report.present = true;
      pushIssue(
        dataset,
        "error",
        "SOURCE_ERROR",
        `Could not open source: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    if (!reader) return;
    report.present = true;

    if (reader.headers) {
      const headerError = validateHeaders(dataset, reader.headers);
      if (headerError) {
        pushIssue(dataset, "error", "HEADER_MISSING", headerError);
        await closeReader(reader);
        return;
      }
    }

    const seenTeamIds = new Set<number>();
    let rowIndex = 0;

    try {
      for await (const record of reader.records) {
        rowIndex += 1;
        const rowNumber = record.rowNumber ?? rowIndex;
        report.total += 1;
        if (record.error) {
          report.skipped += 1;
          pushIssue(dataset, "error", "CSV_ROW_MALFORMED", record.error, {
            row: rowNumber,
          });
          continue;
        }
        const ctx = createRowContext(dataset, rowNumber, now);
        const row = record.values;
        const teamId = positiveIntegerOf(row.team_id);
        if (teamId === null) {
          ctx.addError(
            "INVALID_ID",
            "Team ID must be a positive integer.",
            "team_id",
          );
        } else {
          ctx.recordId = String(teamId);
        }
        const existingTeam =
          teamId !== null ? await getById(workingStorage.teams, teamId) : null;
        if (teamId !== null && !existingTeam) {
          ctx.addError(
            "MISSING_REFERENCE",
            `Team ${teamId} was not found.`,
            "team_id",
          );
        }
        if (teamId !== null && seenTeamIds.has(teamId)) {
          ctx.addError(
            "DUPLICATE_CREST",
            `Team ${teamId} appears more than once in team_crests.`,
            "team_id",
          );
        }

        const imageValue =
          textOf(row.image_base64) !== "" ? row.image_base64 : row.image;
        const bytes = toImageBytes(imageValue);
        let mimeType: CrestMimeType | null = null;
        let updatedAt: string | null = null;
        if (!bytes || bytes.length === 0) {
          ctx.addError(
            "INVALID_CREST",
            "Crest image data is missing or is not valid base64.",
            "image_base64",
          );
        } else {
          mimeType = detectCrestMimeType(bytes);
          if (!mimeType) {
            ctx.addError(
              "INVALID_CREST",
              "Crest must be a PNG, JPEG, or WebP image.",
              "image_base64",
            );
          } else {
            if (bytes.length > MAX_CREST_BYTES) {
              ctx.addError(
                "INVALID_CREST",
                "Crest image must be 1 MB or smaller.",
                "image_base64",
              );
            }
            const dimensions = detectCrestDimensions(bytes, mimeType);
            if (!dimensions) {
              ctx.addError(
                "INVALID_CREST",
                "Could not read the crest image dimensions.",
                "image_base64",
              );
            } else if (
              dimensions.width > MAX_CREST_DIMENSION ||
              dimensions.height > MAX_CREST_DIMENSION
            ) {
              ctx.addError(
                "INVALID_CREST",
                "Crest image must be 2048 pixels or smaller on each side.",
                "image_base64",
              );
            }
          }
          const declaredMime = textOf(row.mime_type).toLowerCase();
          if (declaredMime && mimeType && declaredMime !== mimeType) {
            ctx.addWarning(
              "CREST_MIME_MISMATCH",
              `Declared crest MIME type "${declaredMime}" does not match detected type "${mimeType}".`,
              "mime_type",
            );
          }
          updatedAt = optionalText(row.updated_at);
        }

        emitRowIssues(dataset, rowNumber, ctx);
        if (
          ctx.errors.length > 0 ||
          !existingTeam ||
          !bytes ||
          !mimeType ||
          teamId === null
        ) {
          report.skipped += 1;
          continue;
        }
        seenTeamIds.add(teamId);

        const hasExistingCrest = Boolean(
          existingTeam.crest_url || existingTeam.crest_media_id,
        );
        if (
          hasExistingCrest &&
          (updatedAt === null || existingTeam.crest_updated_at === updatedAt)
        ) {
          report.unchanged += 1;
          continue;
        }

        const crestUpdatedAt = updatedAt ?? now;
        if (dryRun) {
          if (hasExistingCrest) {
            report.updated += 1;
          } else {
            report.imported += 1;
          }
          continue;
        }
        if (!options.uploadCrest) {
          report.skipped += 1;
          pushIssue(
            dataset,
            "warning",
            "CREST_UPLOAD_SKIPPED",
            `No crest uploader was configured; crest for team ${teamId} was not migrated.`,
            { row: rowNumber, recordId: String(teamId), field: "image_base64" },
          );
          continue;
        }
        let uploaded;
        try {
          uploaded = await options.uploadCrest({
            teamId,
            mimeType,
            bytes,
            updatedAt: crestUpdatedAt,
          });
        } catch (error) {
          report.skipped += 1;
          pushIssue(
            dataset,
            "error",
            "CREST_UPLOAD_FAILED",
            `Could not upload crest for team ${teamId}: ${error instanceof Error ? error.message : String(error)}`,
            { row: rowNumber, recordId: String(teamId), field: "image_base64" },
          );
          continue;
        }
        if (!uploaded) {
          report.skipped += 1;
          pushIssue(
            dataset,
            "warning",
            "CREST_UPLOAD_SKIPPED",
            `The crest uploader declined team ${teamId}'s crest.`,
            { row: rowNumber, recordId: String(teamId), field: "image_base64" },
          );
          continue;
        }
        const url = optionalText(uploaded.url);
        if (!url || !isAllowedPhotoUrl(url)) {
          report.skipped += 1;
          pushIssue(
            dataset,
            "error",
            "CREST_UPLOAD_FAILED",
            `The crest uploader returned an invalid URL for team ${teamId}.`,
            { row: rowNumber, recordId: String(teamId), field: "image_base64" },
          );
          continue;
        }
        const nextTeam: TeamDocument = {
          ...existingTeam,
          crest_media_id: optionalText(uploaded.mediaId),
          crest_url: url,
          crest_updated_at: crestUpdatedAt,
        };
        await workingStorage.teams.put(String(teamId), nextTeam);
        if (hasExistingCrest) {
          report.updated += 1;
        } else {
          report.imported += 1;
        }
      }
    } catch (error) {
      pushIssue(
        dataset,
        "error",
        "SOURCE_ERROR",
        `Failed while reading source: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  for (const dataset of MIGRATION_DATASETS) {
    if (dataset === "team_crests") continue;
    await processCollection(
      dataset as Exclude<MigrationDataset, "team_crests">,
    );
  }
  await processCrests();

  const datasets = MIGRATION_DATASETS.map((dataset) =>
    datasetReports.get(dataset)!,
  );
  const errors = issues.filter((issue) => issue.level === "error").length;
  const totals = datasets.reduce(
    (sum, dataset) => ({
      total: sum.total + dataset.total,
      imported: sum.imported + dataset.imported,
      updated: sum.updated + dataset.updated,
      unchanged: sum.unchanged + dataset.unchanged,
      skipped: sum.skipped + dataset.skipped,
      warnings: sum.warnings + dataset.warnings,
      errors: sum.errors,
    }),
    {
      total: 0,
      imported: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
      warnings: 0,
      errors,
    },
  );

  return {
    ok: errors === 0,
    dryRun,
    startedAt: now,
    datasets,
    issues,
    totals,
  };
}
