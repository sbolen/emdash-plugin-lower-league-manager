import { describe, expect, it } from "vitest";
import { calculateStandings } from "./standings";
import type { MatchInput, PlayerMatchStatsInput, TeamInput } from "./types";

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

function team(id: number, name: string): TeamInput {
  return { id, name };
}

function order(rows: ReturnType<typeof calculateStandings>): number[] {
  return rows.map((row) => row.teamId);
}

describe("calculateStandings", () => {
  it("sorts by points, then goal difference, then goals scored", () => {
    const teams = [
      team(1, "Alpha"),
      team(2, "Bravo"),
      team(3, "Charlie"),
      team(4, "Delta"),
    ];
    const matches = [
      match(1, 1, 4, 3, 2), // Alpha: 3 pts, GD +1, GF 3
      match(2, 2, 3, 2, 1), // Bravo: 3 pts, GD +1, GF 2
    ];

    const rows = calculateStandings({ teams, matches });

    expect(order(rows)).toEqual([1, 2, 4, 3]);
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3, 4]);
    expect(rows[0]).toMatchObject({
      teamId: 1,
      played: 1,
      won: 1,
      points: 3,
      goalsFor: 3,
      goalsAgainst: 2,
      goalDifference: 1,
      form: ["W"],
    });
    // Delta and Charlie both have 0 points and -1 GD; Delta has more goals scored.
    expect(rows[2]?.teamId).toBe(4);
    expect(rows[3]?.teamId).toBe(3);
  });

  it("breaks equal points, goal difference, and goals scored by head-to-head points", () => {
    const teams = [team(1, "Alpha"), team(2, "Bravo"), team(3, "Charlie")];
    const matches = [
      match(1, 1, 2, 1, 0), // Alpha beats Bravo
      match(2, 3, 1, 2, 1), // Charlie beats Alpha
      match(3, 2, 3, 2, 1), // Bravo beats Charlie
    ];

    const rows = calculateStandings({ teams, matches });

    // All have 3 pts, 0 GD: Charlie has 3 GF, then Alpha beats Bravo head-to-head.
    expect(order(rows)).toEqual([3, 1, 2]);
    expect(rows.map((row) => row.points)).toEqual([3, 3, 3]);
  });

  it("uses configured tiebreaker order (head-to-head points can outrank goal difference)", () => {
    const teams = [
      team(1, "Alpha"),
      team(2, "Bravo"),
      team(3, "Charlie"),
      team(4, "Delta"),
    ];
    const matches = [
      match(1, 1, 2, 1, 0), // Alpha beats Bravo
      match(2, 3, 1, 1, 0), // Charlie beats Alpha
      match(3, 3, 4, 1, 0), // Charlie beats Delta
      match(4, 2, 4, 5, 0), // Bravo beats Delta heavily
    ];

    // Charlie has 6 points; Alpha and Bravo are tied on 3 points.
    const h2hFirst = calculateStandings({
      teams,
      matches,
      tiebreakers: ["head_to_head_points"],
    });
    expect(order(h2hFirst)).toEqual([3, 1, 2, 4]);
    expect(h2hFirst[1]).toMatchObject({
      teamId: 1,
      points: 3,
      goalDifference: 0,
    });
    expect(h2hFirst[2]).toMatchObject({
      teamId: 2,
      points: 3,
      goalDifference: 4,
    });

    const goalDifferenceFirst = calculateStandings({ teams, matches });
    expect(order(goalDifferenceFirst)).toEqual([3, 2, 1, 4]);
  });

  it("applies head-to-head goal difference and goals scored only to matches inside the tied group", () => {
    const teams = [
      team(1, "Alpha"),
      team(2, "Bravo"),
      team(3, "Charlie"),
      team(4, "Delta"),
    ];
    const matches = [
      // Alpha, Bravo, Charlie each finish on 3 points after a mini-league cycle.
      match(1, 1, 2, 3, 0), // Alpha beats Bravo 3-0
      match(2, 2, 3, 1, 0), // Bravo beats Charlie 1-0
      match(3, 3, 1, 1, 0), // Charlie beats Alpha 1-0
      // Delta wins all three and finishes first; these matches must not count in H2H.
      match(4, 4, 1, 3, 0),
      match(5, 4, 2, 6, 5),
      match(6, 4, 3, 2, 0),
    ];

    // Inside Alpha/Bravo/Charlie: H2H GF Alpha 3, Bravo 1, Charlie 1.
    // Overall GF would put Bravo ahead (6), so this also checks group restriction.
    const byGoalsScored = calculateStandings({
      teams,
      matches,
      tiebreakers: ["head_to_head_goals_scored"],
    });
    expect(order(byGoalsScored)).toEqual([4, 1, 2, 3]);

    // H2H GD inside the group: Alpha +2, Charlie 0, Bravo -2.
    const byGoalDifference = calculateStandings({
      teams,
      matches,
      tiebreakers: ["head_to_head_goal_difference"],
    });
    expect(order(byGoalDifference)).toEqual([4, 1, 3, 2]);
  });

  it("supports fewest losses and fair play tiebreakers", () => {
    const teams = [
      team(1, "Alpha"),
      team(2, "Bravo"),
      team(3, "Charlie"),
      team(4, "Delta"),
    ];
    const matches = [
      match(1, 1, 4, 1, 0),
      match(2, 3, 1, 1, 0),
      match(3, 2, 3, 0, 0),
      match(4, 2, 4, 0, 0),
      match(5, 4, 2, 0, 0),
    ];

    const fewestLosses = calculateStandings({
      teams,
      matches,
      tiebreakers: ["fewest_losses"],
    });
    // Charlie has 4 points; Alpha and Bravo are tied on 3, and Bravo has no losses.
    expect(order(fewestLosses)).toEqual([3, 2, 1, 4]);
    expect(order(calculateStandings({ teams, matches }))).toEqual([3, 1, 2, 4]);

    const fairPlayTeams = [team(1, "Alpha"), team(2, "Bravo")];
    const fairPlayMatches = [
      match(1, 1, 2, 0, 0),
      match(2, 1, 2, 1, 0, { status: "scheduled" }),
    ];
    const cardStats: PlayerMatchStatsInput[] = [
      {
        matchId: 1,
        playerId: 10,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 0,
        assists: 0,
        yellowCards: 1,
        redCards: 0,
        cleanSheet: true,
        goalsConceded: 0,
      },
      {
        matchId: 1,
        playerId: 11,
        teamId: 2,
        started: true,
        minutesPlayed: 90,
        goals: 0,
        assists: 0,
        yellowCards: 1,
        redCards: 1,
        cleanSheet: true,
        goalsConceded: 0,
      },
      // Stats for a non-completed match must be ignored.
      {
        matchId: 2,
        playerId: 12,
        teamId: 1,
        started: true,
        minutesPlayed: 90,
        goals: 0,
        assists: 0,
        yellowCards: 5,
        redCards: 0,
        cleanSheet: false,
        goalsConceded: 1,
      },
    ];

    const fairPlay = calculateStandings({
      teams: fairPlayTeams,
      matches: fairPlayMatches,
      tiebreakers: ["fair_play"],
      playerMatchStats: cardStats,
    });
    expect(order(fairPlay)).toEqual([1, 2]);
  });

  it("falls back to case-insensitive team name then ID when tiebreakers are exhausted", () => {
    const teams = [
      team(1, "Zulu"),
      team(2, "alpha"),
      team(3, "Bravo"),
      team(4, "alpha"),
    ];
    const rows = calculateStandings({ teams, matches: [], tiebreakers: [] });
    expect(rows.map((row) => row.teamId)).toEqual([2, 4, 3, 1]);
  });

  it("honors an empty tiebreaker list and falls back instead of using goal difference", () => {
    const teams = [team(1, "Alpha"), team(2, "Bravo"), team(3, "Charlie")];
    const matches = [match(1, 3, 1, 5, 0), match(2, 3, 2, 1, 0)];

    const noTiebreakers = calculateStandings({
      teams,
      matches,
      tiebreakers: [],
    });
    // Alpha and Bravo are both on 0 points; with tiebreakers disabled, name order wins.
    expect(order(noTiebreakers)).toEqual([3, 1, 2]);

    // The default order uses goal difference and ranks Bravo ahead of Alpha.
    const withDefaults = calculateStandings({ teams, matches });
    expect(order(withDefaults)).toEqual([3, 2, 1]);
    expect(withDefaults[1]?.teamId).toBe(2);
  });

  it("keeps teams with no matches in the table and includes match-only participants", () => {
    const teams = [team(1, "Alpha"), team(2, "Bravo")];
    const rows = calculateStandings({
      teams,
      matches: [
        match(1, 2, 3, 1, 0),
        match(2, 1, 4, null, null, { status: "scheduled" }),
      ],
    });
    expect(rows.map((row) => row.teamId).sort()).toEqual([1, 2, 3]);
    expect(rows.find((row) => row.teamId === 1)).toMatchObject({
      played: 0,
      points: 0,
    });
  });

  it("does not mutate the input arrays", () => {
    const teams = [team(2, "Bravo"), team(1, "Alpha")];
    const matches = [match(1, 2, 1, 1, 0)];
    const teamsSnapshot = structuredClone(teams);
    const matchesSnapshot = structuredClone(matches);
    calculateStandings({ teams, matches });
    expect(teams).toEqual(teamsSnapshot);
    expect(matches).toEqual(matchesSnapshot);
  });
});
