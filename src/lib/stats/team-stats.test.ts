import { describe, expect, it } from "vitest";
import { calculateTeamSeasonStats } from "./team-stats";
import type { MatchInput, TeamSeasonStats } from "./types";

function match(
  id: number,
  homeTeamId: number,
  awayTeamId: number,
  homeScore: number | null,
  awayScore: number | null,
  overrides: Partial<MatchInput> = {},
): MatchInput {
  return {
    id,
    homeTeamId,
    awayTeamId,
    homeScore,
    awayScore,
    status: "completed",
    kickoffAt: `2026-09-${String(id).padStart(2, "0")}T18:00:00`,
    ...overrides,
  };
}

function byTeam(stats: TeamSeasonStats[]): Map<number, TeamSeasonStats> {
  return new Map(stats.map((row) => [row.teamId, row]));
}

describe("calculateTeamSeasonStats", () => {
  it("aggregates results, goals, points, clean sheets, and form for completed matches only", () => {
    const matches: MatchInput[] = [
      match(1, 1, 2, 2, 0),
      match(2, 3, 1, 1, 1),
      match(3, 2, 3, 3, 2),
      match(4, 1, 3, null, null, { status: "scheduled" }),
      match(5, 1, 2, null, 1),
      match(6, 2, 3, 1, 0, { status: "postponed" }),
      match(7, 1, 1, 5, 0),
    ];

    const stats = byTeam(calculateTeamSeasonStats({ matches }));

    expect(stats.get(1)).toEqual({
      teamId: 1,
      played: 2,
      won: 1,
      drawn: 1,
      lost: 0,
      goalsFor: 3,
      goalsAgainst: 1,
      goalDifference: 2,
      points: 4,
      cleanSheets: 1,
      form: ["W", "D"],
    });
    expect(stats.get(2)).toEqual({
      teamId: 2,
      played: 2,
      won: 1,
      drawn: 0,
      lost: 1,
      goalsFor: 3,
      goalsAgainst: 4,
      goalDifference: -1,
      points: 3,
      cleanSheets: 0,
      form: ["L", "W"],
    });
    expect(stats.get(3)).toEqual({
      teamId: 3,
      played: 2,
      won: 0,
      drawn: 1,
      lost: 1,
      goalsFor: 3,
      goalsAgainst: 4,
      goalDifference: -1,
      points: 1,
      cleanSheets: 0,
      form: ["D", "L"],
    });
  });

  it("counts clean sheets for both sides of a 0-0 draw", () => {
    const stats = byTeam(
      calculateTeamSeasonStats({ matches: [match(1, 1, 2, 0, 0)] }),
    );
    expect(stats.get(1)?.cleanSheets).toBe(1);
    expect(stats.get(2)?.cleanSheets).toBe(1);
    expect(stats.get(1)?.form).toEqual(["D"]);
    expect(stats.get(2)?.form).toEqual(["D"]);
  });

  it("applies custom scoring values", () => {
    const rows = byTeam(
      calculateTeamSeasonStats({
        matches: [match(1, 1, 2, 2, 1), match(2, 2, 3, 0, 0)],
        scoring: { pointsWin: 2, pointsDraw: 1, pointsLoss: 0 },
      }),
    );
    expect(rows.get(1)?.points).toBe(2);
    expect(rows.get(2)?.points).toBe(1);
    expect(rows.get(3)?.points).toBe(1);
  });

  it("orders form chronologically by kickoff (then id) and limits its length", () => {
    const matches: MatchInput[] = [
      match(1, 1, 2, 1, 0, { kickoffAt: "2026-09-05T18:00:00" }),
      match(2, 1, 2, 2, 0, { kickoffAt: "2026-09-01T18:00:00" }),
      match(3, 1, 2, 0, 1, { kickoffAt: "2026-09-03T18:00:00" }),
      match(4, 1, 2, 1, 1, { kickoffAt: "2026-09-03T18:00:00" }),
      match(5, 1, 2, 3, 0, { kickoffAt: "2026-09-07T18:00:00" }),
      match(6, 1, 2, 0, 2, { kickoffAt: "2026-09-09T18:00:00" }),
    ];

    const defaultForm = byTeam(calculateTeamSeasonStats({ matches })).get(
      1,
    )?.form;
    expect(defaultForm).toEqual(["L", "D", "W", "W", "L"]);

    const shortForm = byTeam(
      calculateTeamSeasonStats({ matches, formLength: 2 }),
    ).get(1)?.form;
    expect(shortForm).toEqual(["W", "L"]);

    const noForm = byTeam(
      calculateTeamSeasonStats({ matches, formLength: 0 }),
    ).get(1)?.form;
    expect(noForm).toEqual([]);
  });

  it("includes teams with no matches and teams found only in matches", () => {
    const rows = calculateTeamSeasonStats({
      matches: [match(1, 2, 3, 1, 0)],
      teamIds: [1],
    });
    expect(rows.map((row) => row.teamId)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({
      played: 0,
      points: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      form: [],
    });
  });
});
