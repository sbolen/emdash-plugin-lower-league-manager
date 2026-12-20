import { collectAll, getAll, getById } from "../storage/league-storage";
import type { SquadMemberDocument } from "../storage/schema";
import {
  normalizeShirtNumber,
  parseShirtNumber,
  shirtNumberSortValue,
} from "../lib/validation";
import { withMutationLock, nowIso, type MutationContext } from "./context";
import { MutationError } from "./errors";
import { asRecord, positiveIntegerValue, throwIfErrors } from "./input";

export interface RosterEntryInput {
  season_id: number;
  team_id: number;
  player_id: number;
  shirt_number: string | null;
}

function parseKeys(record: Record<string, unknown>): RosterEntryInput {
  const errors: string[] = [];
  const season_id = positiveIntegerValue(record.season_id);
  const team_id = positiveIntegerValue(record.team_id);
  const player_id = positiveIntegerValue(record.player_id);
  const rawShirt = record.shirt_number;
  let shirt_number: string | null = null;
  if (rawShirt !== null && rawShirt !== undefined && rawShirt !== "") {
    const parsed = parseShirtNumber(rawShirt);
    if (!parsed.valid) {
      errors.push("Shirt number must be 0, 00, or 1-99, or blank.");
    }
    shirt_number = parsed.value;
  }
  if (season_id === null) errors.push("Choose a season.");
  if (team_id === null) errors.push("Choose a team.");
  if (player_id === null) errors.push("Choose a player.");
  throwIfErrors(errors);
  return {
    season_id: season_id!,
    team_id: team_id!,
    player_id: player_id!,
    shirt_number,
  };
}

function docId(
  input: Pick<RosterEntryInput, "season_id" | "team_id" | "player_id">,
): string {
  return `${input.season_id}:${input.team_id}:${input.player_id}`;
}

function shirtKey(input: RosterEntryInput): string | null {
  return input.shirt_number === null
    ? null
    : `${input.season_id}:${input.team_id}:${input.shirt_number}`;
}

async function validateReferences(
  ctx: MutationContext,
  input: RosterEntryInput,
): Promise<void> {
  const [season, team, player] = await Promise.all([
    getById(ctx.storage.seasons, input.season_id),
    getById(ctx.storage.teams, input.team_id),
    getById(ctx.storage.players, input.player_id),
  ]);
  if (!season) throw MutationError.validation("Choose a valid season.");
  if (!team) throw MutationError.validation("Choose a valid team.");
  if (!player) throw MutationError.validation("Choose a valid player.");
}

async function assertShirtAvailable(
  ctx: MutationContext,
  input: RosterEntryInput,
  selfId: string | null,
): Promise<void> {
  if (input.shirt_number === null) return;
  const existing = await getAll(ctx.storage.squad_members);
  if (
    existing.some(
      (entry) =>
        `${entry.season_id}:${entry.team_id}:${entry.player_id}` !== selfId &&
        entry.season_id === input.season_id &&
        entry.team_id === input.team_id &&
        normalizeShirtNumber(entry.shirt_number) === input.shirt_number,
    )
  ) {
    throw MutationError.conflict(
      "That shirt number is already assigned to another player on this team.",
    );
  }
}

export async function listRosterEntries(
  ctx: MutationContext,
): Promise<SquadMemberDocument[]> {
  const entries = await getAll(ctx.storage.squad_members);
  return entries.sort(
    (left, right) =>
      left.season_id - right.season_id ||
      left.team_id - right.team_id ||
      shirtNumberSortValue(left.shirt_number) -
        shirtNumberSortValue(right.shirt_number) ||
      (left.shirt_number ?? "").localeCompare(right.shirt_number ?? "") ||
      left.player_id - right.player_id,
  );
}

async function createRosterEntryUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SquadMemberDocument> {
  const input = parseKeys(asRecord(rawInput));
  await validateReferences(ctx, input);
  const existing = await getById(ctx.storage.squad_members, docId(input));
  if (existing)
    throw MutationError.conflict(
      "That player is already on this team's roster for the season.",
    );
  await assertShirtAvailable(ctx, input, null);
  const timestamp = nowIso(ctx);
  const entry: SquadMemberDocument = {
    ...input,
    shirt_key: shirtKey(input),
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.squad_members.put(docId(input), entry);
  return entry;
}

async function updateRosterEntryUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SquadMemberDocument> {
  const input = parseKeys(asRecord(rawInput));
  const existing = await getById(ctx.storage.squad_members, docId(input));
  if (!existing) throw MutationError.notFound("Roster entry not found.");
  await validateReferences(ctx, input);
  await assertShirtAvailable(ctx, input, docId(input));
  const updated: SquadMemberDocument = {
    ...existing,
    shirt_number: input.shirt_number,
    shirt_key: shirtKey(input),
    updated_at: nowIso(ctx),
  };
  await ctx.storage.squad_members.put(docId(input), updated);
  return updated;
}

async function deleteRosterEntryUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: string }> {
  const input = parseKeys(asRecord(rawInput));
  const id = docId(input);
  const existing = await getById(ctx.storage.squad_members, id);
  if (!existing) throw MutationError.notFound("Roster entry not found.");
  await ctx.storage.squad_members.delete(id);
  return { id };
}

export async function listRosterEntriesForSeason(
  ctx: MutationContext,
  seasonId: number,
) {
  return collectAll(ctx.storage.squad_members, {
    where: { season_id: seasonId },
  });
}

export async function createRosterEntry(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SquadMemberDocument> {
  return withMutationLock(ctx, () => createRosterEntryUnlocked(ctx, rawInput));
}

export async function updateRosterEntry(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<SquadMemberDocument> {
  return withMutationLock(ctx, () => updateRosterEntryUnlocked(ctx, rawInput));
}

export async function deleteRosterEntry(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: string }> {
  return withMutationLock(ctx, () => deleteRosterEntryUnlocked(ctx, rawInput));
}
