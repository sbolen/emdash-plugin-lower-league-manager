export interface PublicPaths {
  table: string;
  fixtures: string;
  fixturesIcs: string;
  teams: string;
  players: string;
  playerStats: string;
  teamStats: string;
  live: string;
  /** Base URL for the plugin's read-only API routes. */
  apiBase: string;
}

export const DEFAULT_PATHS: PublicPaths = {
  table: "/table",
  fixtures: "/fixtures",
  fixturesIcs: "/_emdash/api/plugins/lower-league-manager/ics/fixtures",
  teams: "/teams",
  players: "/players",
  playerStats: "/player-stats",
  teamStats: "/team-stats",
  live: "/live",
  apiBase: "/_emdash/api/plugins/lower-league-manager",
};

export function resolvePaths(overrides?: Partial<PublicPaths>): PublicPaths {
  return { ...DEFAULT_PATHS, ...overrides };
}

export function seasonQueryString(
  seasonSlug: string | null | undefined,
): string {
  return seasonSlug ? `?season=${encodeURIComponent(seasonSlug)}` : "";
}

export function withQuery(
  path: string,
  params: Record<string, string | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      search.set(key, value);
    }
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
