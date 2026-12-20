import { getAll, getById } from "../storage/league-storage";
import type { PlayerMatchStatDocument } from "../storage/schema";
import { withMutationLock, nowIso, type MutationContext } from "./context";
import { MutationError } from "./errors";
import {
  asRecord,
  booleanField,
  integerValue,
  positiveIntegerValue,
  throwIfErrors,
} from "./input";

interface BoxScoreInput {
  match_id: number;
  player_id: number;
  team_id: number;
  started: 0 | 1;
  minutes_played: number;
  goals: number;
  assists: number;
  yellow_cards: number;
  red_cards: number;
  clean_sheet: 0 | 1;
  goals_conceded: number;
}

function parseBoxScore(record: Record<string, unknown>): BoxScoreInput {
  const errors: string[] = [];
  const match_id = positiveIntegerValue(record.match_id);
  const player_id = positiveIntegerValue(record.player_id);
  const team_id = positiveIntegerValue(record.team_id);
  const readCount = (key: string, label: string): number => {
    const value = integerValue(record[key] ?? 0);
    if (value === null) {
      errors.push(`${label} must be a whole number of 0 or more.`);
      return 0;
    }
    return value;
  };
  const minutes_played = readCount("minutes_played", "Minutes played");
  const goals = readCount("goals", "Goals");
  const assists = readCount("assists", "Assists");
  const yellow_cards = readCount("yellow_cards", "Yellow cards");
  const red_cards = readCount("red_cards", "Red cards");
  const goals_conceded = readCount("goals_conceded", "Goals conceded");
  if (match_id === null) errors.push("Choose a match.");
  if (player_id === null) errors.push("Choose a player.");
  if (team_id === null) errors.push("Choose a team.");
  throwIfErrors(errors);
  return {
    match_id: match_id!,
    player_id: player_id!,
    team_id: team_id!,
    started: booleanField(record, "started") ? 1 : 0,
    minutes_played,
    goals,
    assists,
    yellow_cards,
    red_cards,
    clean_sheet: booleanField(record, "clean_sheet") ? 1 : 0,
    goals_conceded,
  };
}

function docId(input: Pick<BoxScoreInput, "match_id" | "player_id">): string {
  return `${input.match_id}:${input.player_id}`;
}

async function validateReferences(
  ctx: MutationContext,
  input: BoxScoreInput,
): Promise<void> {
  const [match, player] = await Promise.all([
    getById(ctx.storage.matches, input.match_id),
    getById(ctx.storage.players, input.player_id),
  ]);
  if (!match) throw MutationError.validation("Choose a valid match.");
  if (!player) throw MutationError.validation("Choose a valid player.");
  if (match.status !== "completed") {
    throw MutationError.validation(
      "Box scores can only be recorded for completed matches.",
    );
  }
  if (
    match.home_team_id !== input.team_id &&
    match.away_team_id !== input.team_id
  ) {
    throw MutationError.validation(
      "Choose one of the teams playing in this match.",
    );
  }
}

export async function listBoxScores(
  ctx: MutationContext,
): Promise<PlayerMatchStatDocument[]> {
  const scores = await getAll(ctx.storage.player_match_stats);
  return scores.sort(
    (left, right) =>
      left.match_id - right.match_id || left.player_id - right.player_id,
  );
}

async function createBoxScoreUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerMatchStatDocument> {
  const input = parseBoxScore(asRecord(rawInput));
  await validateReferences(ctx, input);
  const id = docId(input);
  if (await getById(ctx.storage.player_match_stats, id)) {
    throw MutationError.conflict(
      "A box score already exists for this player and match.",
    );
  }
  const timestamp = nowIso(ctx);
  const score: PlayerMatchStatDocument = {
    ...input,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.player_match_stats.put(id, score);
  return score;
}

async function updateBoxScoreUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerMatchStatDocument> {
  const input = parseBoxScore(asRecord(rawInput));
  const id = docId(input);
  const existing = await getById(ctx.storage.player_match_stats, id);
  if (!existing) throw MutationError.notFound("Box score not found.");
  await validateReferences(ctx, input);
  const updated: PlayerMatchStatDocument = {
    ...existing,
    ...input,
    updated_at: nowIso(ctx),
  };
  await ctx.storage.player_match_stats.put(id, updated);
  return updated;
}

async function deleteBoxScoreUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: string }> {
  const record = asRecord(rawInput);
  const match_id = positiveIntegerValue(record.match_id);
  const player_id = positiveIntegerValue(record.player_id);
  if (match_id === null || player_id === null)
    throw MutationError.validation("Choose a valid box score.");
  const id = `${match_id}:${player_id}`;
  if (!(await getById(ctx.storage.player_match_stats, id)))
    throw MutationError.notFound("Box score not found.");
  await ctx.storage.player_match_stats.delete(id);
  return { id };
}

export async function createBoxScore(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerMatchStatDocument> {
  return withMutationLock(ctx, () => createBoxScoreUnlocked(ctx, rawInput));
}

export async function updateBoxScore(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerMatchStatDocument> {
  return withMutationLock(ctx, () => updateBoxScoreUnlocked(ctx, rawInput));
}

export async function deleteBoxScore(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: string }> {
  return withMutationLock(ctx, () => deleteBoxScoreUnlocked(ctx, rawInput));
}
