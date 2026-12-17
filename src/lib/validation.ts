export const TIEBREAKER_OPTIONS = [
  { value: "goal_difference", label: "Goal difference" },
  { value: "goals_scored", label: "Goals scored" },
  { value: "head_to_head_points", label: "Head-to-head points" },
  {
    value: "head_to_head_goal_difference",
    label: "Head-to-head goal difference",
  },
  { value: "head_to_head_goals_scored", label: "Head-to-head goals scored" },
  { value: "wins", label: "Wins" },
  { value: "fewest_losses", label: "Fewest losses" },
  { value: "fair_play", label: "Fair play (cards)" },
] as const;

export type TiebreakerKey = (typeof TIEBREAKER_OPTIONS)[number]["value"];

export const DEFAULT_TIEBREAKERS: TiebreakerKey[] = [
  "goal_difference",
  "goals_scored",
  "head_to_head_points",
  "head_to_head_goal_difference",
  "wins",
];

export const MAX_TIEBREAKERS = 6;

const TIEBREAKER_VALUES = new Set<string>(
  TIEBREAKER_OPTIONS.map((option) => option.value),
);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function isTiebreakerKey(value: string): value is TiebreakerKey {
  return TIEBREAKER_VALUES.has(value);
}

export function tiebreakerLabel(value: string): string {
  return (
    TIEBREAKER_OPTIONS.find((option) => option.value === value)?.label ?? value
  );
}

export function competitionKindLabel(value: string): string {
  switch (value) {
    case "league":
      return "League";
    case "cup":
      return "Cup";
    case "friendly":
      return "Friendly";
    default:
      return value;
  }
}

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isValidSlug(value: string): boolean {
  return value.length >= 1 && value.length <= 100 && SLUG_PATTERN.test(value);
}

export function optionalText(
  value: FormDataEntryValue | null | undefined,
): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function textValue(
  value: FormDataEntryValue | null | undefined,
): string {
  return typeof value === "string" ? value.trim() : "";
}

export function checkboxValue(
  value: FormDataEntryValue | null | undefined,
): boolean {
  return value === "on" || value === "1" || value === "true";
}

export function parseNonNegativeInteger(value: string): number | null {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parsePositiveInteger(value: string): number | null {
  const parsed = parseNonNegativeInteger(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

const SHIRT_NUMBER_PATTERN = /^(?:0|00|[1-9][0-9]?)$/;

export interface ParsedShirtNumber {
  value: string | null;
  valid: boolean;
}

/**
 * Validate and normalize a shirt number for storage. Shirt numbers are kept as
 * strings so "0" and "00" remain distinct; 1-99 use no leading zeros.
 */
export function parseShirtNumber(value: unknown): ParsedShirtNumber {
  if (value === null || value === undefined) {
    return { value: null, valid: true };
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0 || value > 99) {
      return { value: null, valid: false };
    }
    return { value: String(value), valid: true };
  }
  if (typeof value !== "string") {
    return { value: null, valid: false };
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return { value: null, valid: true };
  }
  if (!SHIRT_NUMBER_PATTERN.test(trimmed)) {
    return { value: null, valid: false };
  }
  return { value: trimmed, valid: true };
}

/**
 * Normalize stored shirt numbers for display and public output. New records
 * store strings ("0", "00", "7"); legacy numeric records display 0 as "00".
 */
export function normalizeShirtNumber(
  value: number | string | null | undefined,
): string | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number") {
    return value === 0 ? "00" : String(value);
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function formatShirtNumber(
  value: number | string | null | undefined,
  fallback = "—",
): string {
  const normalized = normalizeShirtNumber(value);
  return normalized === null ? fallback : normalized;
}

export function shirtNumberSortValue(
  value: number | string | null | undefined,
): number {
  const normalized = normalizeShirtNumber(value);
  if (normalized === null) {
    return Number.MAX_SAFE_INTEGER;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

/**
 * Normalize a `datetime-local` form value into a stored local date-time string
 * (`YYYY-MM-DDTHH:MM:SS`). Kickoff times are entered as local wall-clock times;
 * calendar feeds will pair them with the deployment's timezone later.
 */
export function normalizeLocalDateTime(value: string): string | null {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value.trim());
  if (!match) {
    return null;
  }
  const date = match[1] ?? "";
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  const seconds = match[4] ? Number(match[4]) : 0;
  if (!isValidIsoDate(date)) {
    return null;
  }
  if (hours > 23 || minutes > 59 || seconds > 59) {
    return null;
  }
  return `${date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function toDateTimeInputValue(
  stored: string | null | undefined,
): string {
  if (!stored) {
    return "";
  }
  return stored.slice(0, 16);
}

export function formatKickoff(stored: string): string {
  return stored.slice(0, 16).replace("T", " ");
}

export function parseTiebreakers(formData: FormData): {
  tiebreakers: TiebreakerKey[];
  error: string | null;
} {
  const selected: TiebreakerKey[] = [];
  const seen = new Set<string>();
  for (let index = 1; index <= MAX_TIEBREAKERS; index += 1) {
    const raw = textValue(formData.get(`tiebreaker_${index}`));
    if (!raw) {
      continue;
    }
    if (!isTiebreakerKey(raw)) {
      return {
        tiebreakers: [],
        error: `Tiebreaker ${index} is not a valid option.`,
      };
    }
    if (seen.has(raw)) {
      return {
        tiebreakers: [],
        error: `Each tiebreaker can only be chosen once (${tiebreakerLabel(raw)}).`,
      };
    }
    seen.add(raw);
    selected.push(raw);
  }
  return { tiebreakers: selected, error: null };
}

export function parseTiebreakersJson(value: string): TiebreakerKey[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) {
      return [...DEFAULT_TIEBREAKERS];
    }
    const keys = parsed.filter(
      (entry): entry is TiebreakerKey =>
        typeof entry === "string" && isTiebreakerKey(entry),
    );
    return keys;
  } catch {
    return [...DEFAULT_TIEBREAKERS];
  }
}

export function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /unique constraint failed/i.test(message);
}

export function isAllowedPhotoUrl(value: string): boolean {
  return value.startsWith("/") || /^https?:\/\//i.test(value);
}
