import { describe, expect, it } from "vitest";
import {
  competitionKindLabel,
  DEFAULT_TIEBREAKERS,
  formatKickoff,
  formatShirtNumber,
  isAllowedPhotoUrl,
  isValidIsoDate,
  isValidSlug,
  normalizeLocalDateTime,
  normalizeShirtNumber,
  parseNonNegativeInteger,
  parsePositiveInteger,
  parseShirtNumber,
  parseTiebreakers,
  parseTiebreakersJson,
  shirtNumberSortValue,
  slugify,
  tiebreakerLabel,
  TIEBREAKER_OPTIONS,
  toDateTimeInputValue,
} from "./validation";

function formWith(entries: Record<string, string>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    form.set(key, value);
  }
  return form;
}

describe("slug and number helpers", () => {
  it("slugifies names into URL-safe slugs", () => {
    expect(slugify("Forest Park Rangers FC")).toBe("forest-park-rangers-fc");
    expect(slugify("Café & St. Mary's")).toBe("cafe-st-marys");
    expect(slugify("  --Already--Slugged-- ")).toBe("already-slugged");
    expect(slugify("!!!")).toBe("");
  });

  it("validates slug syntax", () => {
    expect(isValidSlug("2026-fall")).toBe(true);
    expect(isValidSlug("4th-division")).toBe(true);
    expect(isValidSlug("Bad Slug")).toBe(false);
    expect(isValidSlug("-leading")).toBe(false);
    expect(isValidSlug("")).toBe(false);
  });

  it("parses non-negative and positive integers strictly", () => {
    expect(parseNonNegativeInteger("0")).toBe(0);
    expect(parseNonNegativeInteger("12")).toBe(12);
    expect(parseNonNegativeInteger("-1")).toBeNull();
    expect(parseNonNegativeInteger("1.5")).toBeNull();
    expect(parseNonNegativeInteger("abc")).toBeNull();
    expect(parseNonNegativeInteger("")).toBeNull();
    expect(parsePositiveInteger("3")).toBe(3);
    expect(parsePositiveInteger("0")).toBeNull();
  });

  it("parses and formats distinct 0 and 00 shirt numbers", () => {
    expect(parseShirtNumber("0")).toEqual({ value: "0", valid: true });
    expect(parseShirtNumber("00")).toEqual({ value: "00", valid: true });
    expect(parseShirtNumber("7")).toEqual({ value: "7", valid: true });
    expect(parseShirtNumber(0)).toEqual({ value: "0", valid: true });
    expect(parseShirtNumber("07")).toEqual({ value: null, valid: false });
    expect(parseShirtNumber("100")).toEqual({ value: null, valid: false });
    expect(parseShirtNumber("")).toEqual({ value: null, valid: true });
    expect(normalizeShirtNumber("0")).toBe("0");
    expect(normalizeShirtNumber("00")).toBe("00");
    expect(normalizeShirtNumber(0)).toBe("00");
    expect(formatShirtNumber("0")).toBe("0");
    expect(formatShirtNumber("00")).toBe("00");
    expect(formatShirtNumber(0)).toBe("00");
    expect(formatShirtNumber("8")).toBe("8");
    expect(formatShirtNumber(null)).toBe("—");
    expect(formatShirtNumber(undefined, "")).toBe("");
    expect(shirtNumberSortValue("0")).toBe(0);
    expect(shirtNumberSortValue("00")).toBe(0);
    expect(shirtNumberSortValue(null)).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe("date and time helpers", () => {
  it("validates ISO dates", () => {
    expect(isValidIsoDate("2026-09-12")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("09/12/2026")).toBe(false);
  });

  it("normalizes datetime-local values to stored local date-times", () => {
    expect(normalizeLocalDateTime("2026-09-12T18:00")).toBe(
      "2026-09-12T18:00:00",
    );
    expect(normalizeLocalDateTime("2026-09-12T18:00:30")).toBe(
      "2026-09-12T18:00:30",
    );
    expect(normalizeLocalDateTime("2026-09-12T25:00")).toBeNull();
    expect(normalizeLocalDateTime("2026-02-30T18:00")).toBeNull();
    expect(normalizeLocalDateTime("not-a-date")).toBeNull();
  });

  it("formats stored kickoff values for forms and lists", () => {
    expect(toDateTimeInputValue("2026-09-12T18:00:00")).toBe(
      "2026-09-12T18:00",
    );
    expect(toDateTimeInputValue(null)).toBe("");
    expect(formatKickoff("2026-09-12T18:00:00")).toBe("2026-09-12 18:00");
  });
});

describe("tiebreaker parsing", () => {
  it("parses ordered tiebreaker selects, skipping blanks", () => {
    const result = parseTiebreakers(
      formWith({
        tiebreaker_1: "goals_scored",
        tiebreaker_2: "",
        tiebreaker_3: "wins",
      }),
    );
    expect(result).toEqual({
      tiebreakers: ["goals_scored", "wins"],
      error: null,
    });
  });

  it("allows an empty list (points-only standings)", () => {
    expect(parseTiebreakers(formWith({}))).toEqual({
      tiebreakers: [],
      error: null,
    });
  });

  it("rejects duplicates and invalid values", () => {
    const duplicate = parseTiebreakers(
      formWith({ tiebreaker_1: "wins", tiebreaker_2: "wins" }),
    );
    expect(duplicate.error).toContain("only be chosen once");
    const invalid = parseTiebreakers(formWith({ tiebreaker_1: "coin_toss" }));
    expect(invalid.error).toContain("not a valid option");
  });

  it("reads stored tiebreaker JSON with a safe default fallback", () => {
    expect(parseTiebreakersJson(JSON.stringify(DEFAULT_TIEBREAKERS))).toEqual(
      DEFAULT_TIEBREAKERS,
    );
    expect(parseTiebreakersJson("not json")).toEqual(DEFAULT_TIEBREAKERS);
    expect(parseTiebreakersJson('{"not":"array"}')).toEqual(
      DEFAULT_TIEBREAKERS,
    );
    expect(parseTiebreakersJson('["wins", "bogus"]')).toEqual(["wins"]);
    expect(tiebreakerLabel("head_to_head_points")).toBe("Head-to-head points");
    expect(TIEBREAKER_OPTIONS.length).toBeGreaterThanOrEqual(5);
  });
});

describe("competition kind labels", () => {
  it("title-cases known competition types and preserves others", () => {
    expect(competitionKindLabel("league")).toBe("League");
    expect(competitionKindLabel("cup")).toBe("Cup");
    expect(competitionKindLabel("friendly")).toBe("Friendly");
    expect(competitionKindLabel("custom")).toBe("custom");
  });
});

describe("photo URL validation", () => {
  it("accepts site-relative paths and http(s) URLs only", () => {
    expect(isAllowedPhotoUrl("/photos/player.jpg")).toBe(true);
    expect(isAllowedPhotoUrl("https://example.com/player.jpg")).toBe(true);
    expect(isAllowedPhotoUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedPhotoUrl("data:image/png;base64,abc")).toBe(false);
  });
});
