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
/** [longitude, latitude] MapLibre default when a venue has no coordinates yet. */
export const VENUE_MAP_DEFAULT_CENTER: [number, number] = [0, 20];
export const VENUE_MAP_DEFAULT_ZOOM = 1.5;
export const VENUE_MAP_FOCUS_ZOOM = 15;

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
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

export function openStreetMapUrl(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(6);
  const lon = longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
}
