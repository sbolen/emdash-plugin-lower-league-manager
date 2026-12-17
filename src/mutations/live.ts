import { collectAll, getById } from "../storage/league-storage";
import type {
  LiveMatchDocument,
  MatchDocument,
  MatchEventDocument,
  MatchEventType,
  PlayerMatchStatDocument,
} from "../storage/schema";
import {
  getMatchLiveSnapshot,
  type LiveMatchSnapshot,
} from "../lib/public-data";
import { allocateId, nowIso, type MutationContext } from "./context";
import { MutationError } from "./errors";
import {
  asRecord,
  booleanField,
  integerValue,
  positiveIntegerValue,
  text,
  throwIfErrors,
} from "./input";

const EVENT_TYPES: MatchEventType[] = [
  "goal",
  "penalty_scored",
  "penalty_saved",
  "yellow_card",
  "red_card",
];

async function liveMatchFor(ctx: MutationContext, rawInput: unknown) {
  const matchId = positiveIntegerValue(asRecord(rawInput).match_id);
  if (matchId === null) throw MutationError.validation("Choose a valid match.");
  const match = await getById(ctx.storage.matches, matchId);
  if (!match) throw MutationError.notFound("Match not found.");
  return { matchId, match };
}

async function adjustStat(
  ctx: MutationContext,
  event: Pick<
    MatchEventDocument,
    "match_id" | "team_id" | "player_id" | "related_player_id" | "event_type"
  >,
  delta: 1 | -1,
  timestamp: string,
): Promise<void> {
  const apply = async (
    playerId: number | null,
    kind: "goal" | "assist" | "yellow" | "red",
  ) => {
    if (playerId === null) return;
    const id = `${event.match_id}:${playerId}`;
    const existing = await getById(ctx.storage.player_match_stats, id);
    const base: PlayerMatchStatDocument = existing ?? {
      match_id: event.match_id,
      player_id: playerId,
      team_id: event.team_id,
      started: 0,
      minutes_played: 0,
      goals: 0,
      assists: 0,
      yellow_cards: 0,
      red_cards: 0,
      clean_sheet: 0,
      goals_conceded: 0,
      created_at: timestamp,
      updated_at: timestamp,
    };
    const bump = (value: number) => Math.max(0, value + delta);
    const next: PlayerMatchStatDocument = {
      ...base,
      goals: kind === "goal" ? bump(base.goals) : base.goals,
      assists: kind === "assist" ? bump(base.assists) : base.assists,
      yellow_cards:
        kind === "yellow" ? bump(base.yellow_cards) : base.yellow_cards,
      red_cards: kind === "red" ? bump(base.red_cards) : base.red_cards,
      updated_at: timestamp,
    };
    await ctx.storage.player_match_stats.put(id, next);
  };

  if (event.event_type === "goal" || event.event_type === "penalty_scored") {
    await apply(event.player_id, "goal");
    await apply(event.related_player_id, "assist");
  } else if (event.event_type === "yellow_card") {
    await apply(event.player_id, "yellow");
  } else if (event.event_type === "red_card") {
    await apply(event.player_id, "red");
  }
}

async function applyScoreDelta(
  ctx: MutationContext,
  live: LiveMatchDocument,
  match: MatchDocument,
  event: Pick<MatchEventDocument, "team_id" | "event_type">,
  delta: 1 | -1,
  timestamp: string,
): Promise<LiveMatchDocument> {
  const next = { ...live, updated_at: timestamp };
  if (event.event_type === "goal" || event.event_type === "penalty_scored") {
    if (event.team_id === match.home_team_id)
      next.home_score = Math.max(0, live.home_score + delta);
    else if (event.team_id === match.away_team_id)
      next.away_score = Math.max(0, live.away_score + delta);
  }
  await ctx.storage.live_matches.put(String(match.id), next);
  return next;
}

function isScoring(type: MatchEventType): boolean {
  return type === "goal" || type === "penalty_scored";
}

export async function getLiveConsoleState(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<LiveMatchSnapshot> {
  const { matchId } = await liveMatchFor(ctx, rawInput);
  const snapshot = await getMatchLiveSnapshot(ctx.storage, matchId);
  if (!snapshot) throw MutationError.notFound("Match not found.");
  return snapshot;
}

export async function startLiveMatch(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<LiveMatchDocument> {
  const { matchId, match } = await liveMatchFor(ctx, rawInput);
  if (match.status !== "scheduled")
    throw MutationError.validation(
      "Only scheduled matches can be started live.",
    );
  if (await getById(ctx.storage.live_matches, matchId))
    throw MutationError.conflict("This match is already live.");
  const timestamp = nowIso(ctx);
  const live: LiveMatchDocument = {
    match_id: matchId,
    home_score: 0,
    away_score: 0,
    started_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.live_matches.put(String(matchId), live);
  return live;
}

export async function addLiveEvent(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ event: MatchEventDocument; live: LiveMatchDocument }> {
  const record = asRecord(rawInput);
  const { matchId, match } = await liveMatchFor(ctx, record);
  const live = await getById(ctx.storage.live_matches, matchId);
  if (!live)
    throw MutationError.validation(
      "Start the match before adding live events.",
    );
  const errors: string[] = [];
  const team_id = positiveIntegerValue(record.team_id);
  if (
    team_id === null ||
    (team_id !== match.home_team_id && team_id !== match.away_team_id)
  ) {
    errors.push("Choose one of the teams playing in this match.");
  }
  const event_type = text(record, "event_type") as MatchEventType;
  if (!EVENT_TYPES.includes(event_type))
    errors.push("Choose a valid event type.");
  const minute = integerValue(record.minute);
  if (minute === null || minute < 0 || minute > 150)
    errors.push("Minute must be between 0 and 150.");
  const stoppageMinute = integerValue(record.stoppage_minute ?? 0);
  if (stoppageMinute === null || stoppageMinute < 0 || stoppageMinute > 30) {
    errors.push("Stoppage time must be between 0 and 30.");
  }
  const player_id = record.player_id
    ? positiveIntegerValue(record.player_id)
    : null;
  const related_player_id = record.related_player_id
    ? positiveIntegerValue(record.related_player_id)
    : null;
  if (record.player_id && player_id === null)
    errors.push("Choose a valid player or leave it blank.");
  if (record.related_player_id && related_player_id === null)
    errors.push("Choose a valid assist provider or leave it blank.");
  if (
    player_id !== null &&
    related_player_id !== null &&
    player_id === related_player_id
  ) {
    errors.push("The scorer and assist provider must be different players.");
  }
  if (related_player_id !== null && !isScoring(event_type)) {
    errors.push("An assist can only be recorded for a goal or penalty scored.");
  }
  throwIfErrors(errors);
  const [player, related] = await Promise.all([
    player_id !== null
      ? getById(ctx.storage.players, player_id)
      : Promise.resolve(null),
    related_player_id !== null
      ? getById(ctx.storage.players, related_player_id)
      : Promise.resolve(null),
  ]);
  if (player_id !== null && !player)
    throw MutationError.validation("Choose a valid player or leave it blank.");
  if (related_player_id !== null && !related)
    throw MutationError.validation(
      "Choose a valid assist provider or leave it blank.",
    );

  const existing = await collectAll(ctx.storage.match_events);
  const id = await allocateId(
    ctx,
    "match_events",
    existing.map((item) => item.data),
  );
  const timestamp = nowIso(ctx);
  const event: MatchEventDocument = {
    id,
    match_id: matchId,
    team_id: team_id!,
    player_id,
    related_player_id,
    event_type,
    minute: minute!,
    stoppage_minute: stoppageMinute ?? 0,
    created_at: timestamp,
  };
  await ctx.storage.match_events.put(String(id), event);
  const updatedLive = await applyScoreDelta(
    ctx,
    live,
    match,
    event,
    1,
    timestamp,
  );
  await adjustStat(ctx, event, 1, timestamp);
  return { event, live: updatedLive };
}

export async function undoLiveEvent(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number; live: LiveMatchDocument }> {
  const record = asRecord(rawInput);
  const { matchId, match } = await liveMatchFor(ctx, record);
  const live = await getById(ctx.storage.live_matches, matchId);
  if (!live) throw MutationError.validation("This match is not live.");
  const eventId = positiveIntegerValue(record.event_id);
  if (eventId === null)
    throw MutationError.validation("Choose a valid event to undo.");
  const event = await getById(ctx.storage.match_events, eventId);
  if (!event || event.match_id !== matchId)
    throw MutationError.notFound("Event not found.");
  const timestamp = nowIso(ctx);
  const updatedLive = await applyScoreDelta(
    ctx,
    live,
    match,
    event,
    -1,
    timestamp,
  );
  await adjustStat(ctx, event, -1, timestamp);
  await ctx.storage.match_events.delete(String(eventId));
  return { id: eventId, live: updatedLive };
}

export async function finishLiveMatch(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<MatchDocument> {
  const { matchId, match } = await liveMatchFor(ctx, rawInput);
  const live = await getById(ctx.storage.live_matches, matchId);
  if (!live) throw MutationError.validation("This match is not live.");
  const timestamp = nowIso(ctx);
  const completed: MatchDocument = {
    ...match,
    status: "completed",
    home_score: live.home_score,
    away_score: live.away_score,
    updated_at: timestamp,
  };
  await ctx.storage.matches.put(String(matchId), completed);
  await ctx.storage.live_matches.delete(String(matchId));
  return completed;
}

export async function cancelLiveMatch(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const { matchId, match } = await liveMatchFor(ctx, rawInput);
  const live = await getById(ctx.storage.live_matches, matchId);
  if (!live) throw MutationError.validation("This match is not live.");
  const [events, stats] = await Promise.all([
    collectAll(ctx.storage.match_events, { where: { match_id: matchId } }),
    collectAll(ctx.storage.player_match_stats, {
      where: { match_id: matchId },
    }),
  ]);
  await Promise.all([
    ctx.storage.match_events.deleteMany(
      events.map((item) => String(item.data.id)),
    ),
    ctx.storage.player_match_stats.deleteMany(
      stats.map((item) => `${item.data.match_id}:${item.data.player_id}`),
    ),
  ]);
  await ctx.storage.live_matches.delete(String(matchId));
  await ctx.storage.matches.put(String(matchId), {
    ...match,
    home_score: null,
    away_score: null,
    updated_at: nowIso(ctx),
  });
  return { id: matchId };
}
