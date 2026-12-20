import { collectAll, getAll, getById } from "../storage/league-storage";
import type { SeasonDocument } from "../storage/schema";
import {
  withMutationLock,
  allocateId,
  nowIso,
  type MutationContext,
} from "./context";
import { MutationError } from "./errors";
import {
  asRecord,
  booleanProvided,
  booleanField,
  integerValue,
  optionalText,
  parseDateField,
  parseSlug,
  parseTiebreakersInput,
  requireId,
  slugValue,
  text,
  throwIfErrors,
} from "./input";

export interface SeasonInput {
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  is_current: 0 | 1;
  points_win: number;
  points_draw: number;
  points_loss: number;
  tiebreakers: string;
}

function parseSeasonInput(record: Record<string, unknown>): SeasonInput {
  const errors: string[] = [];
  const name = text(record, "name");
  const slug = parseSlug(slugValue(record, name), errors);
  const start_date = parseDateField(record, "start_date", "Start date", errors);
  const end_date = parseDateField(record, "end_date", "End date", errors);
  const points_win = integerValue(record.points_win);
  const points_draw = integerValue(record.points_draw);
  const points_loss = integerValue(record.points_loss);
  const tiebreakers = parseTiebreakersInput(record.tiebreakers, errors);

  if (!name) {
    errors.push("Enter a season name.");
  } else if (name.length > 120) {
    errors.push("Season name must be 120 characters or fewer.");
  }
  if (start_date && end_date && start_date > end_date) {
    errors.push("End date cannot be before the start date.");
  }
  if (points_win === null) {
    errors.push("Points for a win must be a whole number of 0 or more.");
  }
  if (points_draw === null) {
    errors.push("Points for a draw must be a whole number of 0 or more.");
  }
  if (points_loss === null) {
    errors.push("Points for a loss must be a whole number of 0 or more.");
  }
  throwIfErrors(errors);
  return {
    name,
    slug,
    start_date,
    end_date,
    is_current: booleanField(record, "is_current") ? 1 : 0,
    points_win: points_win!,
    points_draw: points_draw!,
    points_loss: points_loss!,
    tiebreakers: JSON.stringify(tiebreakers),
  };
}

export async function listSeasons(
  ctx: MutationContext,
): Promise<SeasonDocument[]> {
  const seasons = await getAll(ctx.storage.seasons);
  return seasons.sort(
    (left, right) =>
      right.is_current - left.is_current ||
      (right.start_date ?? "").localeCompare(left.start_date ?? "") ||
      right.name.localeCompare(left.name),
  );
}

async function clearOtherCurrentSeasons(
  ctx: MutationContext,
  keepId: number,
): Promise<void> {
  const seasons = await getAll(ctx.storage.seasons);
  const timestamp = nowIso(ctx);
  for (const season of seasons) {
    if (season.id !== keepId && season.is_current === 1) {
      await ctx.storage.seasons.put(String(season.id), {
        ...season,
        is_current: 0,
        updated_at: timestamp,
      });
    }
  }
}

async function createSeasonUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SeasonDocument> {
  const record = asRecord(rawInput);
  if (!booleanProvided(record, "is_current")) {
    record.is_current = false;
  }
  const parsed = parseSeasonInput(record);
  const existing = await getAll(ctx.storage.seasons);
  if (existing.some((season) => season.slug === parsed.slug)) {
    throw MutationError.conflict("A season with this URL slug already exists.");
  }
  const id = await allocateId(ctx, "seasons", existing);
  const timestamp = nowIso(ctx);
  const season: SeasonDocument = {
    id,
    ...parsed,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.seasons.put(String(id), season);
  if (season.is_current === 1) {
    await clearOtherCurrentSeasons(ctx, id);
  }
  return season;
}

async function updateSeasonUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SeasonDocument> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.seasons, id);
  if (!existing) {
    throw MutationError.notFound("Season not found.");
  }
  if (!booleanProvided(record, "is_current")) {
    record.is_current = existing.is_current === 1;
  }
  const parsed = parseSeasonInput(record);
  const seasons = await getAll(ctx.storage.seasons);
  if (
    seasons.some((season) => season.id !== id && season.slug === parsed.slug)
  ) {
    throw MutationError.conflict("A season with this URL slug already exists.");
  }
  const updated: SeasonDocument = {
    ...existing,
    ...parsed,
    updated_at: nowIso(ctx),
  };
  await ctx.storage.seasons.put(String(id), updated);
  if (updated.is_current === 1) {
    await clearOtherCurrentSeasons(ctx, id);
  }
  return updated;
}

async function deleteSeasonUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.seasons, id);
  if (!existing) {
    throw MutationError.notFound("Season not found.");
  }

  const competitions = await collectAll(ctx.storage.competitions, {
    where: { season_id: id },
  });
  const competitionIds = competitions.map((item) => item.data.id);
  const matches = await collectAll(ctx.storage.matches, {
    where: { season_id: id },
  });
  const matchIds = matches.map((item) => item.data.id);

  const [memberships, squadMembers, playerStats, events, liveMatches] =
    await Promise.all([
      getAll(ctx.storage.competition_memberships),
      collectAll(ctx.storage.squad_members, { where: { season_id: id } }),
      getAll(ctx.storage.player_match_stats),
      getAll(ctx.storage.match_events),
      getAll(ctx.storage.live_matches),
    ]);

  const membershipIds = memberships
    .filter((membership) => competitionIds.includes(membership.competition_id))
    .map((membership) => `${membership.competition_id}:${membership.team_id}`);
  const statIds = playerStats
    .filter((stat) => matchIds.includes(stat.match_id))
    .map((stat) => `${stat.match_id}:${stat.player_id}`);
  const eventIds = events
    .filter((event) => matchIds.includes(event.match_id))
    .map((event) => String(event.id));
  const liveIds = liveMatches
    .filter((live) => matchIds.includes(live.match_id))
    .map((live) => String(live.match_id));

  await Promise.all([
    ctx.storage.squad_members.deleteMany(
      squadMembers.map(
        (item) =>
          `${item.data.season_id}:${item.data.team_id}:${item.data.player_id}`,
      ),
    ),
    ctx.storage.player_match_stats.deleteMany(statIds),
    ctx.storage.match_events.deleteMany(eventIds),
    ctx.storage.live_matches.deleteMany(liveIds),
    ctx.storage.competition_memberships.deleteMany(membershipIds),
    ctx.storage.matches.deleteMany(matchIds.map(String)),
    ctx.storage.competitions.deleteMany(competitionIds.map(String)),
  ]);
  await ctx.storage.seasons.delete(String(id));
  return { id };
}

export async function createSeason(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SeasonDocument> {
  return withMutationLock(ctx, () => createSeasonUnlocked(ctx, rawInput));
}

export async function updateSeason(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SeasonDocument> {
  return withMutationLock(ctx, () => updateSeasonUnlocked(ctx, rawInput));
}

export async function deleteSeason(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  return withMutationLock(ctx, () => deleteSeasonUnlocked(ctx, rawInput));
}
