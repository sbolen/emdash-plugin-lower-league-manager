import { getAll, getById } from "../storage/league-storage";
import {
  isValidLatitude,
  isValidLongitude,
  parseCoordinateInput,
} from "../lib/geo";
import type { VenueDocument } from "../storage/schema";
import {
  withMutationLock,
  allocateId,
  nowIso,
  type MutationContext,
} from "./context";
import { MutationError } from "./errors";
import {
  asRecord,
  optionalText,
  parseSlug,
  requireId,
  slugValue,
  text,
  throwIfErrors,
} from "./input";

interface VenueInput {
  name: string;
  slug: string;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country: string | null;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
}

function parseVenueInput(record: Record<string, unknown>): VenueInput {
  const errors: string[] = [];
  const name = text(record, "name");
  const slug = parseSlug(slugValue(record, name), errors);
  const address_line1 = optionalText(record, "address_line1");
  const address_line2 = optionalText(record, "address_line2");
  const latitudeInput = parseCoordinateInput(record.latitude);
  const longitudeInput = parseCoordinateInput(record.longitude);
  if (!name) {
    errors.push("Enter a venue name.");
  } else if (name.length > 120) {
    errors.push("Venue name must be 120 characters or fewer.");
  }
  if (
    (address_line1?.length ?? 0) > 160 ||
    (address_line2?.length ?? 0) > 160
  ) {
    errors.push("Address lines must be 160 characters or fewer.");
  }
  if (
    !latitudeInput.empty &&
    (!latitudeInput.valid ||
      latitudeInput.value === null ||
      !isValidLatitude(latitudeInput.value))
  ) {
    errors.push("Latitude must be a number between -90 and 90.");
  }
  if (
    !longitudeInput.empty &&
    (!longitudeInput.valid ||
      longitudeInput.value === null ||
      !isValidLongitude(longitudeInput.value))
  ) {
    errors.push("Longitude must be a number between -180 and 180.");
  }
  if (
    (latitudeInput.value === null) !== (longitudeInput.value === null) &&
    (latitudeInput.valid || latitudeInput.empty) &&
    (longitudeInput.valid || longitudeInput.empty)
  ) {
    errors.push("Enter both latitude and longitude, or leave both blank.");
  }
  const hasValidPair =
    latitudeInput.valid &&
    longitudeInput.valid &&
    latitudeInput.value !== null &&
    longitudeInput.value !== null &&
    isValidLatitude(latitudeInput.value) &&
    isValidLongitude(longitudeInput.value);
  throwIfErrors(errors);
  return {
    name,
    slug,
    address_line1,
    address_line2,
    city: optionalText(record, "city"),
    region: optionalText(record, "region"),
    postal_code: optionalText(record, "postal_code"),
    country: optionalText(record, "country"),
    notes: optionalText(record, "notes"),
    latitude: hasValidPair ? latitudeInput.value : null,
    longitude: hasValidPair ? longitudeInput.value : null,
  };
}

export async function listVenues(
  ctx: MutationContext,
): Promise<VenueDocument[]> {
  const venues = await getAll(ctx.storage.venues);
  return venues.sort((left, right) => left.name.localeCompare(right.name));
}

async function createVenueUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<VenueDocument> {
  const record = asRecord(rawInput);
  const parsed = parseVenueInput(record);
  const existing = await getAll(ctx.storage.venues);
  if (existing.some((venue) => venue.slug === parsed.slug)) {
    throw MutationError.conflict("A venue with this URL slug already exists.");
  }
  const id = await allocateId(ctx, "venues", existing);
  const timestamp = nowIso(ctx);
  const venue: VenueDocument = {
    id,
    ...parsed,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await ctx.storage.venues.put(String(id), venue);
  return venue;
}

async function updateVenueUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<VenueDocument> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.venues, id);
  if (!existing) {
    throw MutationError.notFound("Venue not found.");
  }
  if (!Object.prototype.hasOwnProperty.call(record, "latitude")) {
    record.latitude = existing.latitude ?? "";
  }
  if (!Object.prototype.hasOwnProperty.call(record, "longitude")) {
    record.longitude = existing.longitude ?? "";
  }
  const parsed = parseVenueInput(record);
  const venues = await getAll(ctx.storage.venues);
  if (venues.some((venue) => venue.id !== id && venue.slug === parsed.slug)) {
    throw MutationError.conflict("A venue with this URL slug already exists.");
  }
  const updated: VenueDocument = {
    ...existing,
    ...parsed,
    updated_at: nowIso(ctx),
  };
  await ctx.storage.venues.put(String(id), updated);
  return updated;
}

async function deleteVenueUnlocked(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  const record = asRecord(rawInput);
  const id = requireId(record);
  const existing = await getById(ctx.storage.venues, id);
  if (!existing) {
    throw MutationError.notFound("Venue not found.");
  }
  const [teams, matches] = await Promise.all([
    getAll(ctx.storage.teams),
    getAll(ctx.storage.matches),
  ]);
  const timestamp = nowIso(ctx);
  for (const team of teams) {
    if (team.home_venue_id === id) {
      await ctx.storage.teams.put(String(team.id), {
        ...team,
        home_venue_id: null,
        updated_at: timestamp,
      });
    }
  }
  for (const match of matches) {
    if (match.venue_id === id) {
      await ctx.storage.matches.put(String(match.id), {
        ...match,
        venue_id: null,
        updated_at: timestamp,
      });
    }
  }
  await ctx.storage.venues.delete(String(id));
  return { id };
}

export async function createVenue(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<VenueDocument> {
  return withMutationLock(ctx, () => createVenueUnlocked(ctx, rawInput));
}

export async function updateVenue(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<VenueDocument> {
  return withMutationLock(ctx, () => updateVenueUnlocked(ctx, rawInput));
}

export async function deleteVenue(
  ctx: MutationContext,
  rawInput: unknown,
): Promise<{ id: number }> {
  return withMutationLock(ctx, () => deleteVenueUnlocked(ctx, rawInput));
}
