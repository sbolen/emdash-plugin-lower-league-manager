import {
  getCompletedMatches,
  type PlayerSeasonStats,
  type PlayerSeasonStatsInput,
} from "./types";

function flagValue(value: number | boolean): number {
  return value ? 1 : 0;
}

/**
 * Aggregate per-match player box scores into season totals per player and team.
 * Only rows belonging to completed matches are counted so stale or provisional
 * box-score entries never leak into published totals.
 */
export function calculatePlayerSeasonStats(
  input: PlayerSeasonStatsInput,
): PlayerSeasonStats[] {
  const completedMatchIds = new Set(
    getCompletedMatches(input.matches).map((match) => match.id),
  );
  const totals = new Map<string, PlayerSeasonStats>();

  for (const row of input.stats) {
    if (!completedMatchIds.has(row.matchId)) {
      continue;
    }
    const key = `${row.playerId}:${row.teamId}`;
    let stats = totals.get(key);
    if (!stats) {
      stats = {
        playerId: row.playerId,
        teamId: row.teamId,
        appearances: 0,
        starts: 0,
        minutesPlayed: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        cleanSheets: 0,
        goalsConceded: 0,
      };
      totals.set(key, stats);
    }

    const started = flagValue(row.started);
    const minutes = Math.max(0, Number(row.minutesPlayed) || 0);
    if (started === 1 || minutes > 0) {
      stats.appearances += 1;
    }
    stats.starts += started;
    stats.minutesPlayed += minutes;
    stats.goals += Math.max(0, Number(row.goals) || 0);
    stats.assists += Math.max(0, Number(row.assists) || 0);
    stats.yellowCards += Math.max(0, Number(row.yellowCards) || 0);
    stats.redCards += Math.max(0, Number(row.redCards) || 0);
    stats.cleanSheets += flagValue(row.cleanSheet);
    stats.goalsConceded += Math.max(0, Number(row.goalsConceded) || 0);
  }

  return [...totals.values()].sort(
    (left, right) =>
      left.playerId - right.playerId || left.teamId - right.teamId,
  );
}
