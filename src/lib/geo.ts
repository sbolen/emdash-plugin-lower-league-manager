/**
 * Venue map helpers backed by OpenFreeMap vector tiles and MapLibre.
 *
 * Coordinates are stored as optional latitude/longitude decimal degrees on
 * venue documents. OpenFreeMap requires no API key and allows commercial use
 * with attribution; MapLibre adds the OpenFreeMap/OpenStreetMap attribution
 * automatically when given the style URL below.
 */

export const VENUE_MAP_STYLE_URL =
  "https://tiles.openfreemap.org/styles/liberty";
export const VENUE_MAP_ADDRESS_SEARCH_URL =
  "https://nominatim.openstreetmap.org/search";
/** [longitude, latitude] MapLibre default when a venue has no coordinates yet. */
export const VENUE_MAP_DEFAULT_CENTER: [number, number] = [0, 20];
export const VENUE_MAP_DEFAULT_ZOOM = 1.5;
export const VENUE_MAP_FOCUS_ZOOM = 15;
export const VENUE_MAP_PICKER_ZOOM = 16;

export interface VenueCoordinates {
  latitude: number;
  longitude: number;
}

export interface ParsedCoordinate {
  value: number | null;
  valid: boolean;
  empty: boolean;
}

const DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

export function parseCoordinateInput(raw: unknown): ParsedCoordinate {
  if (raw === null || raw === undefined) {
    return { value: null, valid: true, empty: true };
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw)
      ? { value: raw, valid: true, empty: false }
      : { value: null, valid: false, empty: false };
  }
  if (typeof raw !== "string") {
    return { value: null, valid: false, empty: false };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null, valid: true, empty: true };
  }
  if (!DECIMAL_PATTERN.test(trimmed)) {
    return { value: null, valid: false, empty: false };
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed)
    ? { value: parsed, valid: true, empty: false }
    : { value: null, valid: false, empty: false };
}

export function normalizeCoordinate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function readVenueCoordinates(
  latitude: unknown,
  longitude: unknown,
): VenueCoordinates | null {
  const lat = normalizeCoordinate(latitude);
  const lon = normalizeCoordinate(longitude);
  if (
    lat === null ||
    lon === null ||
    !isValidLatitude(lat) ||
    !isValidLongitude(lon)
  ) {
    return null;
  }
  return { latitude: lat, longitude: lon };
}

export function formatCoordinates(latitude: number, longitude: number): string {
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

export interface AddressSearchResult {
  latitude: number;
  longitude: number;
  displayName: string;
}

/**
 * Build an explicit, one-shot Nominatim search URL. This is used only from
 * the admin venue form when the operator submits a search, never for
 * autocomplete or public visitor traffic.
 */
export function buildAddressSearchUrl(query: string): string {
  const url = new URL(VENUE_MAP_ADDRESS_SEARCH_URL);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", query.trim());
  return url.toString();
}

export function parseAddressSearchResponse(
  payload: unknown,
): AddressSearchResult | null {
  if (!Array.isArray(payload) || payload.length === 0) {
    return null;
  }
  const first: unknown = payload[0];
  if (typeof first !== "object" || first === null) {
    return null;
  }
  const record = first as Record<string, unknown>;
  const latitude =
    typeof record.lat === "string" ? Number(record.lat) : record.lat;
  const longitude =
    typeof record.lon === "string" ? Number(record.lon) : record.lon;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !isValidLatitude(latitude) ||
    !isValidLongitude(longitude)
  ) {
    return null;
  }
  const displayName =
    typeof record.display_name === "string" ? record.display_name.trim() : "";
  return { latitude, longitude, displayName };
}

export function openStreetMapUrl(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(6);
  const lon = longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
}
