import { collectAll, getAll, getById } from "../storage/league-storage";
import type { CompetitionDocument, CompetitionKind } from "../storage/schema";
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
  optionalText,
  parseSlug,
  parseTeamIds,
  positiveIntegerValue,
  requireId,
  slugValue,
  text,
  throwIfErrors,
} from "./input";

export interface CompetitionWithTeams extends CompetitionDocument {
  team_ids: number[];
}

interface CompetitionInput {
  season_id: number;
  name: string;
  slug: string;
  kind: CompetitionKind;
  description: string | null;
  display_order: number;
}

function parseCompetitionInput(record: Record<string, unknown>): {
  competition: CompetitionInput;
  teamIds: number[];
} {
  const errors: string[] = [];
  const season_id = positiveIntegerValue(record.season_id);
  const name = text(record, "name");
  const slug = parseSlug(slugValue(record, name), errors);
  const kindValue = text(record, "kind") || "league";
  const display_order = integerValue(record.display_order ?? 0);
  const teamIds = parseTeamIds(record.team_ids, errors);

  if (season_id === null) {
    errors.push("Choose a season.");
  }
  if (!name) {
    errors.push("Enter a competition name.");
  } else if (name.length > 120) {
    errors.push("Competition name must be 120 characters or fewer.");
  }
  if (!["league", "cup", "friendly"].includes(kindValue)) {
    errors.push("Choose a valid competition type.");
  }
  if (display_order === null) {
    errors.push("Display order must be a whole number of 0 or more.");
  }
  throwIfErrors(errors);
  return {
    competition: {
      season_id: season_id!,
      name,
      slug,
      kind: kindValue as CompetitionKind,
      description: optionalText(record, "description"),
      display_order: display_order!,
    },
    teamIds,
  };
}

async function assertTeamsExist(
  ctx: MutationContext,
  teamIds: number[],
): Promise<void> {
  if (teamIds.length === 0) {
    return;
  }
  const teams = await getAll(ctx.storage.teams);
  const known = new Set(teams.map((team) => team.id));
  if (teamIds.some((id) => !known.has(id))) {
    throw MutationError.validation("Choose valid teams.");
  }
}

async function setCompetitionTeams(
  ctx: MutationContext,
  competitionId: number,
  teamIds: number[],
  timestamp: string,
): Promise<void> {
  const existing = await getAll(ctx.storage.competition_memberships);
  const requested = new Set(teamIds);
  const current = existing.filter(
    (membership) => membership.competition_id === competitionId,
  );
  const currentTeamIds = new Set(
    current.map((membership) => membership.team_id),
  );
  const removeIds = current
    .filter((membership) => !requested.has(membership.team_id))
    .map((membership) => `${membership.competition_id}:${membership.team_id}`);
  const addItems = teamIds
    .filter((teamId) => !currentTeamIds.has(teamId))
    .map((teamId) => ({
      id: `${competitionId}:${teamId}`,
      data: {
        competition_id: competitionId,
        team_id: teamId,
        created_at: timestamp,
      },
    }));
  if (removeIds.length > 0) {
    await ctx.storage.competition_memberships.deleteMany(removeIds);
  }
  if (addItems.length > 0) {
    await ctx.storage.competition_memberships.putMany(addItems);
  }
}

export async function listCompetitions(
  ctx: MutationContext,
): Promise<CompetitionWithTeams[]> {
  const [competitions, memberships] = await Promise.all([
    getAll(ctx.storage.competitions),
    getAll(ctx.storage.competition_memberships),
  ]);
  const byCompetition = new Map<number, number[]>();
  for (const membership of memberships) {
    const list = byCompetition.get(membership.competition_id) ?? [];
    list.push(membership.team_id);
    byCompetition.set(membership.competition_id, list);
  }
  return competitions
    .map((competition) => ({
      ...competition,
      team_ids: (byCompetition.get(competition.id) ?? []).sort((a, b) => a - b),
    }))
    .sort(
      (left, right) =>
        left.season_id - right.season_id ||
        left.display_order - right.display_order ||
        left.name.localeCompare(right.name),
    );
}

async function createCompetitionUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<CompetitionWithTeams> {
  const record = asRecord(rawInput);
  const { competition, teamIds } = parseCompetitionInput(record);
  const [season, existing, teams] = await Promise.all([
    getById(ctx.storage.seasons, competition.season_id),
    getAll(ctx.storage.competitions),
    getAll(ctx.storage.teams),
  ]);
  if (!season) {
    throw MutationError.validation("Choose a valid season.");
  }
  if (
    existing.some(
      (entry) =>
        entry.season_id === competition.season_id &&
        entry.slug === competition.slug,
    )
  ) {
    throw MutationError.conflict(
      "This season already has a competition with that URL slug.",
    );
  }
  if (
    existing.some(
      (entry) =>
        entry.season_id === competition.season_id &&
        entry.name === competition.name,
    )
  ) {
    throw MutationError.conflict(
      "This season already has a competition with that name.",
    );
  }
  const knownTeamIds = new Set(teams.map((team) => team.id));
  if (teamIds.some((id) => !knownTeamIds.has(id))) {
    throw MutationError.validation("Choose valid teams.");
  }
  await assertTeamsExist(ctx, teamIds);
  const id = await allocateId(
    ctx,
    "competitions",
    existing.length > 0 ? existing : [],
  );
  const timestamp = nowIso(ctx);
  const created: CompetitionDocument = {
    id,
    ...competition,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.competitions.put(String(id), created);
  await setCompetitionTeams(ctx, id, teamIds, timestamp);
  return { ...created, team_ids: [...teamIds].sort((a, b) => a - b) };
}

async function updateCompetitionUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<CompetitionWithTeams> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.competitions, id);
  if (!existing) {
    throw MutationError.notFound("Competition not found.");
  }
  const { competition, teamIds } = parseCompetitionInput(record);
  const [season, allCompetitions, teams] = await Promise.all([
    getById(ctx.storage.seasons, competition.season_id),
    getAll(ctx.storage.competitions),
    getAll(ctx.storage.teams),
  ]);
  if (!season) {
    throw MutationError.validation("Choose a valid season.");
  }
  if (
    allCompetitions.some(
      (entry) =>
        entry.id !== id &&
        entry.season_id === competition.season_id &&
        entry.slug === competition.slug,
    )
  ) {
    throw MutationError.conflict(
      "This season already has a competition with that URL slug.",
    );
  }
  if (
    allCompetitions.some(
      (entry) =>
        entry.id !== id &&
        entry.season_id === competition.season_id &&
        entry.name === competition.name,
    )
  ) {
    throw MutationError.conflict(
      "This season already has a competition with that name.",
    );
  }
  const knownTeamIds = new Set(teams.map((team) => team.id));
  if (teamIds.some((teamId) => !knownTeamIds.has(teamId))) {
    throw MutationError.validation("Choose valid teams.");
  }
  await assertTeamsExist(ctx, teamIds);
  const timestamp = nowIso(ctx);
  const updated: CompetitionDocument = {
    ...existing,
    ...competition,
    updated_at: timestamp,
  };
  await ctx.storage.competitions.put(String(id), updated);
  await setCompetitionTeams(ctx, id, teamIds, timestamp);
  if (existing.season_id !== updated.season_id) {
    const matches = await collectAll(ctx.storage.matches, {
      where: { competition_id: id },
    });
    for (const item of matches) {
      await ctx.storage.matches.put(String(item.data.id), {
        ...item.data,
        season_id: updated.season_id,
        updated_at: timestamp,
      });
    }
  }
  return { ...updated, team_ids: [...teamIds].sort((a, b) => a - b) };
}

async function deleteCompetitionUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.competitions, id);
  if (!existing) {
    throw MutationError.notFound("Competition not found.");
  }
  const matches = await collectAll(ctx.storage.matches, {
    where: { competition_id: id },
  });
  const matchIds = matches.map((item) => item.data.id);
  const [memberships, playerStats, events, liveMatches] = await Promise.all([
    collectAll(ctx.storage.competition_memberships, {
      where: { competition_id: id },
    }),
    getAll(ctx.storage.player_match_stats),
    getAll(ctx.storage.match_events),
    getAll(ctx.storage.live_matches),
  ]);
  await Promise.all([
    ctx.storage.competition_memberships.deleteMany(
      memberships.map(
        (item) => `${item.data.competition_id}:${item.data.team_id}`,
      ),
    ),
    ctx.storage.player_match_stats.deleteMany(
      playerStats
        .filter((stat) => matchIds.includes(stat.match_id))
        .map((stat) => `${stat.match_id}:${stat.player_id}`),
    ),
    ctx.storage.match_events.deleteMany(
      events
        .filter((event) => matchIds.includes(event.match_id))
        .map((event) => String(event.id)),
    ),
    ctx.storage.live_matches.deleteMany(
      liveMatches
        .filter((live) => matchIds.includes(live.match_id))
        .map((live) => String(live.match_id)),
    ),
    ctx.storage.matches.deleteMany(matchIds.map(String)),
  ]);
  await ctx.storage.competitions.delete(String(id));
  return { id };
}

export async function createCompetition(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<CompetitionWithTeams> {
  return withMutationLock(ctx, () => createCompetitionUnlocked(ctx, rawInput));
}

export async function updateCompetition(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<CompetitionWithTeams> {
  return withMutationLock(ctx, () => updateCompetitionUnlocked(ctx, rawInput));
}

export async function deleteCompetition(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  return withMutationLock(ctx, () => deleteCompetitionUnlocked(ctx, rawInput));
}
