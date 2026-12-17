import { MutationError } from "./errors";
import {
  isTiebreakerKey,
  isValidIsoDate,
  isValidSlug,
  MAX_TIEBREAKERS,
  normalizeLocalDateTime,
  parseNonNegativeInteger,
  parsePositiveInteger,
  slugify,
  type TiebreakerKey,
} from "../lib/validation";

export function asRecord(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw MutationError.validation("Send a JSON object.");
  }
  return input as Record<string, unknown>;
}

export function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

export function rawString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

export function optionalText(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = text(record, key);
  return value.length > 0 ? value : null;
}

export function booleanField(
  record: Record<string, unknown>,
  key: string,
): boolean {
  const value = record[key];
  return (
    value === true ||
    value === 1 ||
    value === "1" ||
    value === "on" ||
    value === "true"
  );
}

export function booleanProvided(
  record: Record<string, unknown>,
  key: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function integerValue(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : null;
  }
  if (typeof value === "string") {
    return parseNonNegativeInteger(value.trim());
  }
  return null;
}

export function positiveIntegerValue(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === "string") {
    return parsePositiveInteger(value.trim());
  }
  return null;
}

export function optionalPositiveInteger(
  record: Record<string, unknown>,
  key: string,
): number | null {
  const value = record[key];
  if (value === null || value === undefined || value === "") {
    return null;
  }
  return positiveIntegerValue(value);
}

export function requireId(record: Record<string, unknown>): number {
  const id = positiveIntegerValue(record.id);
  if (id === null) {
    throw MutationError.validation("Choose a valid record to edit.");
  }
  return id;
}

export function slugValue(
  record: Record<string, unknown>,
  fallback: string,
): string {
  const provided = text(record, "slug");
  return slugify(provided || fallback);
}

export function parseDateField(
  record: Record<string, unknown>,
  key: string,
  label: string,
  errors: string[],
): string | null {
  const value = text(record, key);
  if (!value) {
    return null;
  }
  if (!isValidIsoDate(value)) {
    errors.push(`${label} must be a valid date.`);
    return null;
  }
  return value;
}

export function parseKickoff(
  record: Record<string, unknown>,
  errors: string[],
): string {
  const raw = text(record, "kickoff_at");
  const normalized = normalizeLocalDateTime(raw);
  if (!normalized) {
    errors.push("Enter a valid kickoff date and time.");
    return "";
  }
  return normalized;
}

export function parseTiebreakersInput(
  value: unknown,
  errors: string[],
): TiebreakerKey[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push("Tiebreakers must be a list.");
    return [];
  }
  const selected: TiebreakerKey[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (entry === null || entry === undefined || entry === "") {
      continue;
    }
    if (typeof entry !== "string" || !isTiebreakerKey(entry)) {
      errors.push("Choose valid tiebreakers.");
      return [];
    }
    if (seen.has(entry)) {
      errors.push("Each tiebreaker can only be chosen once.");
      return [];
    }
    if (selected.length >= MAX_TIEBREAKERS) {
      errors.push(`Choose at most ${MAX_TIEBREAKERS} tiebreakers.`);
      return [];
    }
    seen.add(entry);
    selected.push(entry);
  }
  return selected;
}

export function throwIfErrors(errors: string[]): void {
  if (errors.length > 0) {
    throw MutationError.validation(
      errors[0] ?? "Check the form values.",
      errors,
    );
  }
}

export function parseSlug(
  value: string,
  errors: string[],
  label = "URL slug",
): string {
  if (!isValidSlug(value)) {
    errors.push(
      `Enter a ${label} using lowercase letters, numbers, and hyphens.`,
    );
  }
  return value;
}

export function parseOptionalShortName(
  value: string,
  errors: string[],
): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 12) {
    errors.push("Short name must be 12 characters or fewer.");
    return null;
  }
  return trimmed;
}

export function parseTeamIds(value: unknown, errors: string[]): number[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push("Choose valid teams.");
    return [];
  }
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const entry of value) {
    const id = positiveIntegerValue(entry);
    if (id === null) {
      errors.push("Choose valid teams.");
      return [];
    }
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}
