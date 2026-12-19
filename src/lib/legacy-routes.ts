export const PLUGIN_PUBLIC_API_BASE =
  "/_emdash/api/plugins/lower-league-manager";

export interface LegacyPublicRedirectOptions {
  /** Override the plugin public API base used as the redirect target. */
  pluginApiBase?: string;
}

export interface LegacyPublicRedirect {
  /** Site-relative URL of the matching plugin public route. */
  target: string;
  /** True when the target is the no-store live match snapshot route. */
  live: boolean;
}

const DIRECT_ROUTE_MAP: Record<string, string> = {
  standings: "standings",
  "standings.csv": "csv/standings",
  fixtures: "fixtures",
  "fixtures.csv": "csv/fixtures",
  "player-stats": "player-stats",
  "player-stats.csv": "csv/player-stats",
  "team-stats": "team-stats",
  "team-stats.csv": "csv/team-stats",
};

function normalizeLegacyPath(path: string | undefined): string {
  let normalized = (path ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (normalized.startsWith("api/public/")) {
    normalized = normalized.slice("api/public/".length);
  }
  return normalized;
}

/**
 * Map a legacy standalone Lower League Manager public API path to the
 * equivalent EmDash plugin route. Returns null for unknown paths.
 */
export function resolveLegacyPublicRedirect(
  path: string | undefined,
  searchParams: URLSearchParams | string = "",
  options: LegacyPublicRedirectOptions = {},
): LegacyPublicRedirect | null {
  const normalized = normalizeLegacyPath(path);
  const params = new URLSearchParams(searchParams);
  const base = (options.pluginApiBase ?? PLUGIN_PUBLIC_API_BASE).replace(
    /\/+$/,
    "",
  );

  let targetPath = DIRECT_ROUTE_MAP[normalized];
  let live = false;
  if (!targetPath) {
    const match = /^matches\/(\d+)\/live$/.exec(normalized);
    if (!match) {
      return null;
    }
    targetPath = "live";
    live = true;
    params.set("matchId", match[1]!);
  }

  const query = params.toString();
  return {
    target: `${base}/${targetPath}${query ? `?${query}` : ""}`,
    live,
  };
}
