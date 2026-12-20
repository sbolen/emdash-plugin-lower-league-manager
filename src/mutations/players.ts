import { collectAll, getAll, getById } from "../storage/league-storage";
import type { PlayerDocument, PlayerPosition } from "../storage/schema";
import { isValidCountryCode, resolveCountryCode } from "../lib/countries";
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
  booleanField,
  booleanProvided,
  optionalText,
  parseSlug,
  requireId,
  slugValue,
  text,
  throwIfErrors,
} from "./input";

interface PlayerInput {
  first_name: string;
  last_name: string;
  display_name: string | null;
  slug: string;
  position: PlayerPosition | null;
  nationality: string | null;
  photo_url: string | null;
  photo_media_id: string | null;
  photo_consent: 0 | 1;
  bio: string | null;
  is_active: 0 | 1;
}

function parsePlayerInput(record: Record<string, unknown>): PlayerInput {
  const errors: string[] = [];
  const first_name = text(record, "first_name");
  const last_name = text(record, "last_name");
  const display_name = optionalText(record, "display_name");
  const slug = parseSlug(
    slugValue(record, `${first_name} ${last_name}`),
    errors,
  );
  const positionValue = text(record, "position");
  const nationalityValue = text(record, "nationality");
  const nationality = nationalityValue
    ? resolveCountryCode(nationalityValue)
    : null;
  const photo_url = optionalText(record, "photo_url");
  const photo_media_id = optionalText(record, "photo_media_id");
  const photo_consent = booleanField(record, "photo_consent");

  if (!first_name) errors.push("Enter a first name.");
  else if (first_name.length > 80)
    errors.push("First name must be 80 characters or fewer.");
  if (!last_name) errors.push("Enter a last name.");
  else if (last_name.length > 80)
    errors.push("Last name must be 80 characters or fewer.");
  if (!["", "GK", "DF", "MF", "FW"].includes(positionValue)) {
    errors.push("Choose a valid position.");
  }
  if (nationality && !isValidCountryCode(nationality)) {
    errors.push("Choose a valid nationality.");
  }
  if (photo_url && !isAllowedPhotoUrl(photo_url)) {
    errors.push("Photo URL must be a site-relative path or an http(s) URL.");
  }
  if (photo_url && !photo_consent) {
    errors.push("Confirm photo consent before adding a photo URL.");
  }
  throwIfErrors(errors);
  return {
    first_name,
    last_name,
    display_name,
    slug,
    position: positionValue ? (positionValue as PlayerPosition) : null,
    nationality,
    photo_url,
    photo_media_id,
    photo_consent: photo_consent ? 1 : 0,
    bio: optionalText(record, "bio"),
    is_active: booleanProvided(record, "is_active")
      ? booleanField(record, "is_active")
        ? 1
        : 0
      : 1,
  };
}

export async function listPlayers(
  ctx: MutationContext,
): Promise<PlayerDocument[]> {
  const players = await getAll(ctx.storage.players);
  return players.sort(
    (left, right) =>
      left.last_name.localeCompare(right.last_name) ||
      left.first_name.localeCompare(right.first_name),
  );
}

async function createPlayerUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerDocument> {
  const parsed = parsePlayerInput(asRecord(rawInput));
  const existing = await getAll(ctx.storage.players);
  if (existing.some((player) => player.slug === parsed.slug)) {
    throw MutationError.conflict("A player with this URL slug already exists.");
  }
  const id = await allocateId(ctx, "players", existing);
  const timestamp = nowIso(ctx);
  const player: PlayerDocument = {
    id,
    ...parsed,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.players.put(String(id), player);
  return player;
}

async function updatePlayerUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerDocument> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.players, id);
  if (!existing) throw MutationError.notFound("Player not found.");
  if (!booleanProvided(record, "is_active"))
    record.is_active = existing.is_active === 1;
  if (!Object.prototype.hasOwnProperty.call(record, "nationality")) {
    record.nationality = existing.nationality ?? "";
  }
  if (!Object.prototype.hasOwnProperty.call(record, "photo_media_id")) {
    record.photo_media_id = existing.photo_media_id ?? "";
  }
  const parsed = parsePlayerInput(record);
  const players = await getAll(ctx.storage.players);
  if (
    players.some((player) => player.id !== id && player.slug === parsed.slug)
  ) {
    throw MutationError.conflict("A player with this URL slug already exists.");
  }
  const updated: PlayerDocument = {
    ...existing,
    ...parsed,
    updated_at: nowIso(ctx),
  };
  await ctx.storage.players.put(String(id), updated);
  return updated;
}

async function deletePlayerUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const id = requireId(asRecord(rawInput));
  if (!(await getById(ctx.storage.players, id)))
    throw MutationError.notFound("Player not found.");
  const [roster, stats, events] = await Promise.all([
    collectAll(ctx.storage.squad_members, { where: { player_id: id } }),
    collectAll(ctx.storage.player_match_stats, { where: { player_id: id } }),
    getAll(ctx.storage.match_events),
  ]);
  await Promise.all([
    ctx.storage.squad_members.deleteMany(
      roster.map(
        (item) =>
          `${item.data.season_id}:${item.data.team_id}:${item.data.player_id}`,
      ),
    ),
    ctx.storage.player_match_stats.deleteMany(
      stats.map((item) => `${item.data.match_id}:${item.data.player_id}`),
    ),
    ...events
      .filter(
        (event) => event.player_id === id || event.related_player_id === id,
      )
      .map((event) =>
        ctx.storage.match_events.put(String(event.id), {
          ...event,
          player_id: event.player_id === id ? null : event.player_id,
          related_player_id:
            event.related_player_id === id ? null : event.related_player_id,
        }),
      ),
  ]);
  await ctx.storage.players.delete(String(id));
  return { id };
}

export async function createPlayer(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerDocument> {
  return withMutationLock(ctx, () => createPlayerUnlocked(ctx, rawInput));
}

export async function updatePlayer(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<PlayerDocument> {
  return withMutationLock(ctx, () => updatePlayerUnlocked(ctx, rawInput));
}

export async function deletePlayer(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  return withMutationLock(ctx, () => deletePlayerUnlocked(ctx, rawInput));
}
