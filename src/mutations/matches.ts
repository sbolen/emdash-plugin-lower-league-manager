import { collectAll, getAll, getById } from "../storage/league-storage";
import type { MatchDocument, MatchStatus } from "../storage/schema";
import {
  withMutationLock,
  allocateId,
  nowIso,
  type MutationContext,
} from "./context";
import { MutationError } from "./errors";
import {
  asRecord,
  integerValue,
  optionalPositiveInteger,
  optionalText,
  parseKickoff,
  positiveIntegerValue,
  requireId,
  text,
  throwIfErrors,
} from "./input";

const MATCH_STATUSES: MatchStatus[] = [
  "scheduled",
  "completed",
  "postponed",
  "cancelled",
];

interface MatchInput {
  competition_id: number;
  season_id: number;
  matchweek: number | null;
  home_team_id: number;
  away_team_id: number;
  venue_id: number | null;
  kickoff_at: string;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  notes: string | null;
}

function parseMatchInput(
  record: Record<string, unknown>,
  seasonId: number,
): MatchInput {
  const errors: string[] = [];
  const competition_id = positiveIntegerValue(record.competition_id);
  const home_team_id = positiveIntegerValue(record.home_team_id);
  const away_team_id = positiveIntegerValue(record.away_team_id);
  const venue_id = optionalPositiveInteger(record, "venue_id");
  const matchweek = optionalPositiveInteger(record, "matchweek");
  const statusValue = text(record, "status") || "scheduled";
  const kickoff_at = parseKickoff(record, errors);

  if (competition_id === null) {
    errors.push("Choose a competition.");
  }
  if (home_team_id === null) {
    errors.push("Choose a home team.");
  }
  if (away_team_id === null) {
    errors.push("Choose an away team.");
  }
  if (
    home_team_id !== null &&
    away_team_id !== null &&
    home_team_id === away_team_id
  ) {
    errors.push("Home and away teams must be different.");
  }
  if (
    record.matchweek !== null &&
    record.matchweek !== undefined &&
    record.matchweek !== "" &&
    matchweek === null
  ) {
    errors.push("Matchweek must be a whole number of 1 or more.");
  }
  if (
    record.venue_id !== null &&
    record.venue_id !== undefined &&
    record.venue_id !== "" &&
    venue_id === null
  ) {
    errors.push("Choose a valid venue or leave it blank.");
  }
  if (!MATCH_STATUSES.includes(statusValue as MatchStatus)) {
    errors.push("Choose a valid match status.");
  }
  let home_score: number | null = null;
  let away_score: number | null = null;
  if (statusValue === "completed") {
    home_score = integerValue(record.home_score);
    away_score = integerValue(record.away_score);
    if (home_score === null) {
      errors.push("Enter a home score of 0 or more for a completed match.");
    }
    if (away_score === null) {
      errors.push("Enter an away score of 0 or more for a completed match.");
    }
  }
  throwIfErrors(errors);
  return {
    competition_id: competition_id!,
    season_id: seasonId,
    matchweek,
    home_team_id: home_team_id!,
    away_team_id: away_team_id!,
    venue_id,
    kickoff_at,
    status: statusValue as MatchStatus,
    home_score,
    away_score,
    notes: optionalText(record, "notes"),
  };
}

async function validateReferences(
  ctx: MutationContext,
  input: MatchInput,
): Promise<void> {
  const [competition, homeTeam, awayTeam, venue] = await Promise.all([
    getById(ctx.storage.competitions, input.competition_id),
    getById(ctx.storage.teams, input.home_team_id),
    getById(ctx.storage.teams, input.away_team_id),
    input.venue_id !== null
      ? getById(ctx.storage.venues, input.venue_id)
      : Promise.resolve(null),
  ]);
  if (!competition) {
    throw MutationError.validation("Choose a valid competition.");
  }
  if (!homeTeam) {
    throw MutationError.validation("Choose a valid home team.");
  }
  if (!awayTeam) {
    throw MutationError.validation("Choose a valid away team.");
  }
  if (input.venue_id !== null && !venue) {
    throw MutationError.validation("Choose a valid venue or leave it blank.");
  }
}

export async function listMatches(
  ctx: MutationContext,
): Promise<MatchDocument[]> {
  const matches = await getAll(ctx.storage.matches);
  return matches.sort(
    (left, right) =>
      left.kickoff_at.localeCompare(right.kickoff_at) || left.id - right.id,
  );
}

async function createMatchUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<MatchDocument> {
  const record = asRecord(rawInput);
  const competitionId = positiveIntegerValue(record.competition_id);
  const competition =
    competitionId !== null
      ? await getById(ctx.storage.competitions, competitionId)
      : null;
  if (!competition) {
    throw MutationError.validation("Choose a valid competition.");
  }
  const parsed = parseMatchInput(record, competition.season_id);
  await validateReferences(ctx, parsed);
  const existing = await getAll(ctx.storage.matches);
  const id = await allocateId(ctx, "matches", existing);
  const timestamp = nowIso(ctx);
  const match: MatchDocument = {
    id,
    ...parsed,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.matches.put(String(id), match);
  return match;
}

async function updateMatchUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<MatchDocument> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.matches, id);
  if (!existing) {
    throw MutationError.notFound("Fixture not found.");
  }
  const competitionId = positiveIntegerValue(record.competition_id);
  const competition =
    competitionId !== null
      ? await getById(ctx.storage.competitions, competitionId)
      : null;
  if (!competition) {
    throw MutationError.validation("Choose a valid competition.");
  }
  const parsed = parseMatchInput(record, competition.season_id);
  await validateReferences(ctx, parsed);
  const timestamp = nowIso(ctx);
  const updated: MatchDocument = {
    ...existing,
    ...parsed,
    updated_at: timestamp,
  };
  await ctx.storage.matches.put(String(id), updated);
  if (updated.status !== "scheduled") {
    const live = await getById(ctx.storage.live_matches, id);
    if (live) {
      await ctx.storage.live_matches.delete(String(id));
    }
  }
  return updated;
}

async function deleteMatchUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.matches, id);
  if (!existing) {
    throw MutationError.notFound("Fixture not found.");
  }
  const [stats, events, live] = await Promise.all([
    collectAll(ctx.storage.player_match_stats, { where: { match_id: id } }),
    collectAll(ctx.storage.match_events, { where: { match_id: id } }),
    getById(ctx.storage.live_matches, id),
  ]);
  await Promise.all([
    ctx.storage.player_match_stats.deleteMany(
      stats.map((item) => `${item.data.match_id}:${item.data.player_id}`),
    ),
    ctx.storage.match_events.deleteMany(
      events.map((item) => String(item.data.id)),
    ),
    live ? ctx.storage.live_matches.delete(String(id)) : Promise.resolve(false),
  ]);
  await ctx.storage.matches.delete(String(id));
  return { id };
}

export async function createMatch(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<MatchDocument> {
  return withMutationLock(ctx, () => createMatchUnlocked(ctx, rawInput));
}

export async function updateMatch(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<MatchDocument> {
  return withMutationLock(ctx, () => updateMatchUnlocked(ctx, rawInput));
}

export async function deleteMatch(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  return withMutationLock(ctx, () => deleteMatchUnlocked(ctx, rawInput));
}
