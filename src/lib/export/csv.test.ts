import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell, exportFilename, serializeCsv } from "./csv";

describe("CSV serialization", () => {
  it("quotes commas, quotes, newlines, and leading/trailing whitespace", () => {
    expect(escapeCsvCell("Riverside, IL")).toBe('"Riverside, IL"');
    expect(escapeCsvCell('He said "hello"')).toBe('"He said ""hello"""');
    expect(escapeCsvCell("line one\nline two")).toBe('"line one\nline two"');
    expect(escapeCsvCell(" padded ")).toBe('" padded "');
    expect(escapeCsvCell("plain")).toBe("plain");
  });

  it("renders numbers and booleans without turning negatives into formulas", () => {
    expect(escapeCsvCell(-2)).toBe("-2");
    expect(escapeCsvCell(0)).toBe("0");
    expect(escapeCsvCell(3.5)).toBe("3.5");
    expect(escapeCsvCell(true)).toBe("true");
    expect(escapeCsvCell(false)).toBe("false");
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell(Number.NaN)).toBe("");
  });

  it("neutralizes spreadsheet formula injection in text cells", () => {
    for (const value of [
      "=SUM(A1:A2)",
      "+cmd",
      "-1+1",
      "@SUM(A1)",
      "  =1+1",
      "\t+1",
    ]) {
      expect(escapeCsvCell(value).startsWith("'")).toBe(true);
    }
    expect(escapeCsvCell("Rivera")).toBe("Rivera");
  });

  it("uses CRLF line endings, a trailing newline, and an optional UTF-8 BOM", () => {
    const csv = serializeCsv(
      [
        ["Player", "Goals"],
        ["Sam Rivera", 2],
      ],
      { bom: true },
    );
    expect(csv).toBe("\uFEFFPlayer,Goals\r\nSam Rivera,2\r\n");
    expect(serializeCsv([])).toBe("");
  });

  it("builds rows from column definitions", () => {
    const csv = buildCsv(
      [{ name: "Riverside", points: 3 }],
      [
        { header: "Team", value: (row) => row.name },
        { header: "Points", value: (row) => row.points },
      ],
      { bom: true },
    );
    expect(csv).toBe("\uFEFFTeam,Points\r\nRiverside,3\r\n");
  });

  it("builds safe dated filenames", () => {
    expect(
      exportFilename(
        "standings",
        ["2026 Fall", "4th/Division"],
        new Date("2026-12-16T12:00:00Z"),
      ),
    ).toBe(
      "lower-league-manager_2026-fall_4th-division_standings_2026-12-16.csv",
    );
  });
});
