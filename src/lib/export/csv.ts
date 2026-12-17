export type CsvCell = string | number | boolean | null | undefined;

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => CsvCell;
}

export interface CsvOptions {
  /** Prefix the output with a UTF-8 BOM so Excel detects UTF-8 correctly. */
  bom?: boolean;
}

function neutralizeFormula(value: string): string {
  if (/^\s*[=+\-@]/.test(value) || /^[\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  const safe = neutralizeFormula(value);
  if (/[",\r\n]/.test(safe) || safe !== safe.trim()) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Serialize rows of cells to RFC 4180 CSV with CRLF line endings and a trailing
 * newline. Numbers (including negative goal differences) are never treated as
 * formulas; string cells that could be interpreted as spreadsheet formulas are
 * prefixed with an apostrophe.
 */
export function serializeCsv(
  rows: CsvCell[][],
  options: CsvOptions = {},
): string {
  const body = rows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\r\n");
  const withTrailingNewline = body.length > 0 ? `${body}\r\n` : "";
  return `${options.bom ? "\uFEFF" : ""}${withTrailingNewline}`;
}

export function buildCsv<T>(
  rows: T[],
  columns: CsvColumn<T>[],
  options: CsvOptions = {},
): string {
  const headerRow = columns.map((column) => column.header);
  const dataRows = rows.map((row) =>
    columns.map((column) => column.value(row)),
  );
  return serializeCsv([headerRow, ...dataRows], options);
}

export function exportFilename(
  dataset: string,
  context: string[] = [],
  date = new Date(),
): string {
  const segments = [
    "lower-league-manager",
    ...context,
    dataset,
    date.toISOString().slice(0, 10),
  ]
    .map((segment) =>
      segment
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, ""),
    )
    .filter(Boolean);
  return `${segments.join("_")}.csv`;
}

export function csvDownloadResponse(
  csv: string,
  filename: string,
  options: { cacheControl?: string } = {},
): Response {
  const headers = new Headers();
  headers.set("content-type", "text/csv; charset=utf-8");
  headers.set("content-disposition", `attachment; filename="${filename}"`);
  headers.set("cache-control", options.cacheControl ?? "no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(csv, { headers });
}
