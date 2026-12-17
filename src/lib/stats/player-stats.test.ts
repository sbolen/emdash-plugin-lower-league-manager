import { describe, expect, it } from "vitest";
import { calculatePlayerSeasonStats } from "./player-stats";
import type { MatchInput, PlayerMatchStatsInput } from "./types";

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

function playerRow(
  overrides: Partial<PlayerMatchStatsInput> &
    Pick<PlayerMatchStatsInput, "matchId" | "playerId" | "teamId">,
): PlayerMatchStatsInput {
  return {
    started: false,
    minutesPlayed: 0,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    cleanSheet: false,
    goalsConceded: 0,
    ...overrides,
  };
}

describe("calculatePlayerSeasonStats", () => {
  it("aggregates appearances, starts, minutes, goals, assists, cards, and goalkeeper stats", () => {
    const matches = [match(1, 1, 2, 2, 0), match(2, 2, 1, 1, 1)];
    const stats: PlayerMatchStatsInput[] = [
      playerRow({
        matchId: 1,
        playerId: 1,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 1,
        assists: 1,
        yellowCards: 1,
      }),
      playerRow({
        matchId: 2,
        playerId: 1,
        teamId: 1,
        started: false,
        minutesPlayed: 30,
        goals: 1,
        assists: 0,
        redCards: 1,
      }),
      playerRow({
        matchId: 1,
        playerId: 2,
        teamId: 2,
        started: true,
        minutesPlayed: 90,
        cleanSheet: false,
        goalsConceded: 2,
      }),
      playerRow({
        matchId: 2,
        playerId: 2,
        teamId: 2,
        started: true,
        minutesPlayed: 90,
        yellowCards: 1,
        cleanSheet: true,
        goalsConceded: 1,
      }),
    ];

    const rows = calculatePlayerSeasonStats({ matches, stats });

    expect(rows).toEqual([
      {
        playerId: 1,
        teamId: 1,
        appearances: 2,
        starts: 1,
        minutesPlayed: 120,
        goals: 2,
        assists: 1,
        yellowCards: 1,
        redCards: 1,
        cleanSheets: 0,
        goalsConceded: 0,
      },
      {
        playerId: 2,
        teamId: 2,
        appearances: 2,
        starts: 2,
        minutesPlayed: 180,
        goals: 0,
        assists: 0,
        yellowCards: 1,
        redCards: 0,
        cleanSheets: 1,
        goalsConceded: 3,
      },
    ]);
  });

  it("does not count unused rows as appearances but keeps recorded event totals", () => {
    const matches = [match(1, 1, 2, 1, 0)];
    const stats = [
      playerRow({ matchId: 1, playerId: 1, teamId: 1 }),
      playerRow({
        matchId: 1,
        playerId: 2,
        teamId: 1,
        started: 1,
        minutesPlayed: 90,
      }),
    ];
    const rows = calculatePlayerSeasonStats({ matches, stats });
    expect(rows[0]).toMatchObject({
      playerId: 1,
      appearances: 0,
      starts: 0,
      minutesPlayed: 0,
    });
    expect(rows[1]).toMatchObject({
      playerId: 2,
      appearances: 1,
      starts: 1,
      minutesPlayed: 90,
    });
  });

  it("ignores stats for matches that are not completed and accepts boolean flags", () => {
    const matches = [
      match(1, 1, 2, 1, 0),
      match(2, 1, 2, null, null, { status: "scheduled" }),
      match(3, 1, 2, 3, 0, { status: "postponed" }),
    ];
    const stats: PlayerMatchStatsInput[] = [
      playerRow({
        matchId: 1,
        playerId: 1,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 1,
      }),
      playerRow({
        matchId: 2,
        playerId: 1,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 5,
      }),
      playerRow({
        matchId: 3,
        playerId: 1,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 4,
      }),
    ];
    const rows = calculatePlayerSeasonStats({ matches, stats });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      playerId: 1,
      appearances: 1,
      goals: 1,
      minutesPlayed: 90,
    });
  });

  it("separates totals when a player appears for more than one team in a season", () => {
    const matches = [match(1, 1, 2, 1, 0), match(2, 2, 1, 1, 1)];
    const stats = [
      playerRow({
        matchId: 1,
        playerId: 1,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 1,
      }),
      playerRow({
        matchId: 2,
        playerId: 1,
        teamId: 2,
        started: true,
        minutesPlayed: 60,
        goals: 0,
      }),
    ];
    const rows = calculatePlayerSeasonStats({ matches, stats });
    expect(rows).toEqual([
      expect.objectContaining({
        playerId: 1,
        teamId: 1,
        appearances: 1,
        minutesPlayed: 90,
        goals: 1,
      }),
      expect.objectContaining({
        playerId: 1,
        teamId: 2,
        appearances: 1,
        minutesPlayed: 60,
        goals: 0,
      }),
    ]);
  });
});
