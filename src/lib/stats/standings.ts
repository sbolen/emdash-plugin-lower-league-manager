import type { TiebreakerKey } from "../validation";
import { DEFAULT_TIEBREAKERS } from "../validation";
import { buildTeamSeasonStats, resolveScoring } from "./team-stats";
import {
  getCompletedMatches,
  type CompletedMatch,
  type PlayerMatchStatsInput,
  type ScoringConfig,
  type StandingsInput,
  type StandingsRow,
  type TeamSeasonStats,
} from "./types";

export const FAIR_PLAY_YELLOW_POINTS = 1;
export const FAIR_PLAY_RED_POINTS = 3;

interface WorkingRow extends TeamSeasonStats {
  name: string;
}

interface SortContext {
  matches: CompletedMatch[];
  scoring: ScoringConfig;
  fairPlay: Map<number, number>;
  tiebreakers: TiebreakerKey[];
}

const LOWER_IS_BETTER: Record<TiebreakerKey, boolean> = {
  goal_difference: false,
  goals_scored: false,
  head_to_head_points: false,
  head_to_head_goal_difference: false,
  head_to_head_goals_scored: false,
  wins: false,
  fewest_losses: true,
  fair_play: true,
};

function computeFairPlayPoints(
  matches: CompletedMatch[],
  stats: PlayerMatchStatsInput[] | undefined,
): Map<number, number> {
  const points = new Map<number, number>();
  if (!stats || stats.length === 0) {
    return points;
  }
  const matchIds = new Set(matches.map((match) => match.id));
  for (const row of stats) {
    if (!matchIds.has(row.matchId)) {
      continue;
    }
    const cardPoints =
      Math.max(0, Number(row.yellowCards) || 0) * FAIR_PLAY_YELLOW_POINTS +
      Math.max(0, Number(row.redCards) || 0) * FAIR_PLAY_RED_POINTS;
    points.set(row.teamId, (points.get(row.teamId) ?? 0) + cardPoints);
  }
  return points;
}

function headToHeadValues(
  group: WorkingRow[],
  matches: CompletedMatch[],
  scoring: ScoringConfig,
  criterion:
    | "head_to_head_points"
    | "head_to_head_goal_difference"
    | "head_to_head_goals_scored",
): Map<number, number> {
  const groupIds = new Set(group.map((row) => row.teamId));
  const table = new Map<
    number,
    { points: number; goalsFor: number; goalsAgainst: number }
  >();
  for (const teamId of groupIds) {
    table.set(teamId, { points: 0, goalsFor: 0, goalsAgainst: 0 });
  }

  for (const match of matches) {
    if (!groupIds.has(match.homeTeamId) || !groupIds.has(match.awayTeamId)) {
      continue;
    }
    const home = table.get(match.homeTeamId);
    const away = table.get(match.awayTeamId);
    if (!home || !away) {
      continue;
    }
    home.goalsFor += match.homeScore;
    home.goalsAgainst += match.awayScore;
    away.goalsFor += match.awayScore;
    away.goalsAgainst += match.homeScore;

    if (match.homeScore > match.awayScore) {
      home.points += scoring.pointsWin;
      away.points += scoring.pointsLoss;
    } else if (match.homeScore === match.awayScore) {
      home.points += scoring.pointsDraw;
      away.points += scoring.pointsDraw;
    } else {
      home.points += scoring.pointsLoss;
      away.points += scoring.pointsWin;
    }
  }

  const values = new Map<number, number>();
  for (const [teamId, row] of table) {
    if (criterion === "head_to_head_points") {
      values.set(teamId, row.points);
    } else if (criterion === "head_to_head_goal_difference") {
      values.set(teamId, row.goalsFor - row.goalsAgainst);
    } else {
      values.set(teamId, row.goalsFor);
    }
  }
  return values;
}

function tiebreakerValues(
  group: WorkingRow[],
  criterion: TiebreakerKey,
  context: SortContext,
) {
  const values = new Map<number, number>();
  if (
    criterion === "head_to_head_points" ||
    criterion === "head_to_head_goal_difference" ||
    criterion === "head_to_head_goals_scored"
  ) {
    return headToHeadValues(group, context.matches, context.scoring, criterion);
  }

  for (const row of group) {
    switch (criterion) {
      case "goal_difference":
        values.set(row.teamId, row.goalDifference);
        break;
      case "goals_scored":
        values.set(row.teamId, row.goalsFor);
        break;
      case "wins":
        values.set(row.teamId, row.won);
        break;
      case "fewest_losses":
        values.set(row.teamId, row.lost);
        break;
      case "fair_play":
        values.set(row.teamId, context.fairPlay.get(row.teamId) ?? 0);
        break;
    }
  }
  return values;
}

function fallbackCompare(left: WorkingRow, right: WorkingRow): number {
  const leftName = left.name.toLowerCase();
  const rightName = right.name.toLowerCase();
  if (leftName < rightName) {
    return -1;
  }
  if (leftName > rightName) {
    return 1;
  }
  return left.teamId - right.teamId;
}

function sortGroup(
  group: WorkingRow[],
  criterionIndex: number,
  context: SortContext,
): WorkingRow[] {
  if (group.length <= 1) {
    return group;
  }
  const criterion = context.tiebreakers[criterionIndex];
  if (!criterion) {
    return [...group].sort(fallbackCompare);
  }

  const values = tiebreakerValues(group, criterion, context);
  const buckets = new Map<number, WorkingRow[]>();
  for (const row of group) {
    const value = values.get(row.teamId) ?? 0;
    const bucket = buckets.get(value);
    if (bucket) {
      bucket.push(row);
    } else {
      buckets.set(value, [row]);
    }
  }

  const lowerIsBetter = LOWER_IS_BETTER[criterion];
  const sortedValues = [...buckets.keys()].sort((left, right) =>
    lowerIsBetter ? left - right : right - left,
  );

  const sorted: WorkingRow[] = [];
  for (const value of sortedValues) {
    const bucket = buckets.get(value);
    if (!bucket) {
      continue;
    }
    if (bucket.length === 1) {
      sorted.push(bucket[0] as WorkingRow);
    } else {
      sorted.push(...sortGroup(bucket, criterionIndex + 1, context));
    }
  }
  return sorted;
}

function toStandingsRow(row: WorkingRow, position: number): StandingsRow {
  return {
    teamId: row.teamId,
    played: row.played,
    won: row.won,
    drawn: row.drawn,
    lost: row.lost,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    goalDifference: row.goalDifference,
    points: row.points,
    cleanSheets: row.cleanSheets,
    form: row.form,
    position,
  };
}

/**
 * Calculate league standings from completed match results.
 *
 * Teams start sorted by points; tied groups then apply the configured tiebreakers
 * in order. Overall criteria use full-season stats, while head-to-head criteria
 * only count matches between the teams still tied in the current group. After
 * all tiebreakers are exhausted, ties fall back to case-insensitive team name
 * and then team ID so output is deterministic.
 */
export function calculateStandings(input: StandingsInput): StandingsRow[] {
  const scoring = resolveScoring(input.scoring);
  const tiebreakers = input.tiebreakers ?? [...DEFAULT_TIEBREAKERS];
  const completedMatches = getCompletedMatches(input.matches);
  const stats = buildTeamSeasonStats(input.matches, {
    scoring,
    teamIds: input.teams.map((team) => team.id),
    formLength: input.formLength,
  });
  const names = new Map<number, string>();
  for (const team of input.teams) {
    if (team.name) {
      names.set(team.id, team.name);
    }
  }

  const workingRows: WorkingRow[] = [...stats.values()].map((row) => ({
    ...row,
    name: names.get(row.teamId) ?? "",
  }));

  workingRows.sort((left, right) => right.points - left.points);

  const context: SortContext = {
    matches: completedMatches,
    scoring,
    fairPlay: computeFairPlayPoints(completedMatches, input.playerMatchStats),
    tiebreakers,
  };

  const sortedRows: WorkingRow[] = [];
  let start = 0;
  while (start < workingRows.length) {
    const points = workingRows[start]?.points ?? 0;
    let end = start + 1;
    while (end < workingRows.length && workingRows[end]?.points === points) {
      end += 1;
    }
    sortedRows.push(...sortGroup(workingRows.slice(start, end), 0, context));
    start = end;
  }

  return sortedRows.map((row, index) => toStandingsRow(row, index + 1));
}
