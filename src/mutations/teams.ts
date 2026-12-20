import { collectAll, getAll, getById } from "../storage/league-storage";
import type { TeamDocument } from "../storage/schema";
import { isAllowedPhotoUrl } from "../lib/validation";
import {
  withMutationLock,
  allocateId,
  nowIso,
  type MutationContext,
} from "./context";
import { MutationError } from "./errors";
import {
  asRecord,
  optionalPositiveInteger,
  optionalText,
  parseOptionalShortName,
  parseSlug,
  requireId,
  slugValue,
  text,
  throwIfErrors,
} from "./input";

interface TeamInput {
  name: string;
  slug: string;
  short_name: string | null;
  home_venue_id: number | null;
  notes: string | null;
  crest_url: string | null;
  crest_media_id: string | null;
}

function parseTeamInput(record: Record<string, unknown>): TeamInput {
  const errors: string[] = [];
  const name = text(record, "name");
  const slug = parseSlug(slugValue(record, name), errors);
  const short_name = parseOptionalShortName(text(record, "short_name"), errors);
  const rawVenue = record.home_venue_id;
  const home_venue_id = optionalPositiveInteger(record, "home_venue_id");
  if (!name) {
    errors.push("Enter a team name.");
  } else if (name.length > 120) {
    errors.push("Team name must be 120 characters or fewer.");
  }
  if (
    rawVenue !== null &&
    rawVenue !== undefined &&
    rawVenue !== "" &&
    home_venue_id === null
  ) {
    errors.push("Choose a valid home venue or leave it blank.");
  }
  const crest_url = optionalText(record, "crest_url");
  if (crest_url && !isAllowedPhotoUrl(crest_url)) {
    errors.push("Crest URL must be a site-relative path or an http(s) URL.");
  }
  throwIfErrors(errors);
  return {
    name,
    slug,
    short_name,
    home_venue_id,
    notes: optionalText(record, "notes"),
    crest_url,
    crest_media_id: optionalText(record, "crest_media_id"),
  };
}

export async function listTeams(ctx: MutationContext): Promise<TeamDocument[]> {
  const teams = await getAll(ctx.storage.teams);
  return teams.sort((left, right) => left.name.localeCompare(right.name));
}

async function assertVenueExists(
  ctx: MutationContext,
  venueId: number | null,
): Promise<void> {
  if (venueId !== null && !(await getById(ctx.storage.venues, venueId))) {
    throw MutationError.validation(
      "Choose a valid home venue or leave it blank.",
    );
  }
}

async function createTeamUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<TeamDocument> {
  const record = asRecord(rawInput);
  const parsed = parseTeamInput(record);
  const existing = await getAll(ctx.storage.teams);
  if (existing.some((team) => team.slug === parsed.slug)) {
    throw MutationError.conflict("A team with this URL slug already exists.");
  }
  await assertVenueExists(ctx, parsed.home_venue_id);
  const id = await allocateId(ctx, "teams", existing);
  const timestamp = nowIso(ctx);
  const team: TeamDocument = {
    id,
    ...parsed,
    crest_updated_at:
      parsed.crest_url || parsed.crest_media_id ? timestamp : null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.teams.put(String(id), team);
  return team;
}

async function updateTeamUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<TeamDocument> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.teams, id);
  if (!existing) {
    throw MutationError.notFound("Team not found.");
  }
  const parsed = parseTeamInput(record);
  const teams = await getAll(ctx.storage.teams);
  if (teams.some((team) => team.id !== id && team.slug === parsed.slug)) {
    throw MutationError.conflict("A team with this URL slug already exists.");
  }
  await assertVenueExists(ctx, parsed.home_venue_id);
  const timestamp = nowIso(ctx);
  const crestChanged =
    existing.crest_url !== parsed.crest_url ||
    existing.crest_media_id !== parsed.crest_media_id;
  const updated: TeamDocument = {
    ...existing,
    ...parsed,
    crest_updated_at:
      parsed.crest_url || parsed.crest_media_id
        ? crestChanged
          ? timestamp
          : existing.crest_updated_at
        : null,
    updated_at: timestamp,
  };
  await ctx.storage.teams.put(String(id), updated);
  return updated;
}

async function deleteTeamUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.teams, id);
  if (!existing) {
    throw MutationError.notFound("Team not found.");
  }
  const [homeMatches, awayMatches] = await Promise.all([
    collectAll(ctx.storage.matches, { where: { home_team_id: id } }),
    collectAll(ctx.storage.matches, { where: { away_team_id: id } }),
  ]);
  if (homeMatches.length + awayMatches.length > 0) {
    throw MutationError.conflict(
      "Remove or reassign this team's fixtures before deleting the team.",
    );
  }
  const [memberships, squadMembers, playerStats] = await Promise.all([
    collectAll(ctx.storage.competition_memberships, { where: { team_id: id } }),
    collectAll(ctx.storage.squad_members, { where: { team_id: id } }),
    collectAll(ctx.storage.player_match_stats, { where: { team_id: id } }),
  ]);
  await Promise.all([
    ctx.storage.competition_memberships.deleteMany(
      memberships.map(
        (item) => `${item.data.competition_id}:${item.data.team_id}`,
      ),
    ),
    ctx.storage.squad_members.deleteMany(
      squadMembers.map(
        (item) =>
          `${item.data.season_id}:${item.data.team_id}:${item.data.player_id}`,
      ),
    ),
    ctx.storage.player_match_stats.deleteMany(
      playerStats.map((item) => `${item.data.match_id}:${item.data.player_id}`),
    ),
  ]);
  await ctx.storage.teams.delete(String(id));
  return { id };
}

export async function createTeam(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<TeamDocument> {
  return withMutationLock(ctx, () => createTeamUnlocked(ctx, rawInput));
}

export async function updateTeam(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<TeamDocument> {
  return withMutationLock(ctx, () => updateTeamUnlocked(ctx, rawInput));
}

export async function deleteTeam(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  return withMutationLock(ctx, () => deleteTeamUnlocked(ctx, rawInput));
}
