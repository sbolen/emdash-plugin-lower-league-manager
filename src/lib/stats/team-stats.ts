import {
  DEFAULT_SCORING,
  getCompletedMatches,
  type MatchInput,
  type ScoringConfig,
  type TeamSeasonStats,
  type TeamStatsInput,
} from "./types";

const DEFAULT_FORM_LENGTH = 5;

export function resolveScoring(
  scoring?: Partial<ScoringConfig>,
): ScoringConfig {
  return {
    pointsWin: scoring?.pointsWin ?? DEFAULT_SCORING.pointsWin,
    pointsDraw: scoring?.pointsDraw ?? DEFAULT_SCORING.pointsDraw,
    pointsLoss: scoring?.pointsLoss ?? DEFAULT_SCORING.pointsLoss,
  };
}

export function buildTeamSeasonStats(
  matches: MatchInput[],
  options: {
    scoring?: Partial<ScoringConfig>;
    teamIds?: number[];
    formLength?: number;
  } = {},
): Map<number, TeamSeasonStats> {
  const scoring = resolveScoring(options.scoring);
  const formLength = Math.max(0, options.formLength ?? DEFAULT_FORM_LENGTH);
  const stats = new Map<number, TeamSeasonStats>();

  function ensureTeam(teamId: number): TeamSeasonStats {
    let row = stats.get(teamId);
    if (!row) {
      row = {
        teamId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
        cleanSheets: 0,
        form: [],
      };
      stats.set(teamId, row);
    }
    return row;
  }

  for (const teamId of options.teamIds ?? []) {
    ensureTeam(teamId);
  }

  const completed = getCompletedMatches(matches)
    .slice()
    .sort((left, right) => {
      const byKickoff = left.kickoffAt.localeCompare(right.kickoffAt);
      return byKickoff !== 0 ? byKickoff : left.id - right.id;
    });

  for (const match of completed) {
    const home = ensureTeam(match.homeTeamId);
    const away = ensureTeam(match.awayTeamId);

    home.played += 1;
    away.played += 1;
    home.goalsFor += match.homeScore;
    home.goalsAgainst += match.awayScore;
    away.goalsFor += match.awayScore;
    away.goalsAgainst += match.homeScore;

    if (match.homeScore > match.awayScore) {
      home.won += 1;
      home.points += scoring.pointsWin;
      away.lost += 1;
      away.points += scoring.pointsLoss;
      home.form.push("W");
      away.form.push("L");
    } else if (match.homeScore === match.awayScore) {
      home.drawn += 1;
      home.points += scoring.pointsDraw;
      away.drawn += 1;
      away.points += scoring.pointsDraw;
      home.form.push("D");
      away.form.push("D");
    } else {
      home.lost += 1;
      home.points += scoring.pointsLoss;
      away.won += 1;
      away.points += scoring.pointsWin;
      home.form.push("L");
      away.form.push("W");
    }

    if (match.awayScore === 0) {
      home.cleanSheets += 1;
    }
    if (match.homeScore === 0) {
      away.cleanSheets += 1;
    }
  }

  for (const row of stats.values()) {
    row.goalDifference = row.goalsFor - row.goalsAgainst;
    row.form = formLength === 0 ? [] : row.form.slice(-formLength);
  }

  return stats;
}

export function calculateTeamSeasonStats(
  input: TeamStatsInput,
): TeamSeasonStats[] {
  const stats = buildTeamSeasonStats(input.matches, {
    scoring: input.scoring,
    teamIds: input.teamIds,
    formLength: input.formLength,
  });
  return [...stats.values()].sort((left, right) => left.teamId - right.teamId);
}
