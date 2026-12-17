import type { TiebreakerKey } from "../validation";

export type FormResult = "W" | "D" | "L";

export interface ScoringConfig {
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
}

export const DEFAULT_SCORING: ScoringConfig = {
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
};

export interface MatchInput {
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  homeScore: number | null;
  awayScore: number | null;
  status: string;
  kickoffAt: string;
}

export type CompletedMatch = MatchInput & {
  homeScore: number;
  awayScore: number;
};

export interface TeamInput {
  id: number;
  name?: string;
}

export interface TeamSeasonStats {
  teamId: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  cleanSheets: number;
  /** Last N results in chronological order (oldest first). Default N is 5. */
  form: FormResult[];
}

export interface StandingsRow extends TeamSeasonStats {
  position: number;
}

export interface PlayerMatchStatsInput {
  matchId: number;
  playerId: number;
  teamId: number;
  started: number | boolean;
  minutesPlayed: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  cleanSheet: number | boolean;
  goalsConceded: number;
}

export interface PlayerSeasonStats {
  playerId: number;
  teamId: number;
  appearances: number;
  starts: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  cleanSheets: number;
  goalsConceded: number;
}

export interface TeamStatsInput {
  matches: MatchInput[];
  teamIds?: number[];
  scoring?: Partial<ScoringConfig>;
  formLength?: number;
}

export interface StandingsInput {
  teams: TeamInput[];
  matches: MatchInput[];
  scoring?: Partial<ScoringConfig>;
  tiebreakers?: TiebreakerKey[];
  playerMatchStats?: PlayerMatchStatsInput[];
  formLength?: number;
}

export interface PlayerSeasonStatsInput {
  matches: MatchInput[];
  stats: PlayerMatchStatsInput[];
}

/**
 * Return only finished matches that carry two valid non-negative integer scores.
 * Scheduled, postponed, canceled, incomplete, and self-referential fixtures are ignored.
 */
export function getCompletedMatches(matches: MatchInput[]): CompletedMatch[] {
  return matches.filter((match): match is CompletedMatch => {
    if (match.status !== "completed") {
      return false;
    }
    if (match.homeTeamId === match.awayTeamId) {
      return false;
    }
    return (
      typeof match.homeScore === "number" &&
      Number.isInteger(match.homeScore) &&
      match.homeScore >= 0 &&
      typeof match.awayScore === "number" &&
      Number.isInteger(match.awayScore) &&
      match.awayScore >= 0
    );
  });
}
