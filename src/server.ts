/**
 * Theme-side server helpers for EmDash Astro routes and components.
 *
 * These helpers read the plugin's storage from the host EmDash database and
 * apply the plugin's settings. They are exported from the built `./server`
 * entrypoint:
 *
 * ```ts
 * import { loadTablePage } from "emdash-plugin-lower-league-manager/server";
 * ```
 */
import { createEmDashLeagueStorage } from "./storage/em-dash-storage";
import { PLUGIN_ID } from "./storage/schema";
import { resolvePluginSettings, type ResolvedPluginSettings } from "./settings";
import type { LeagueStorage } from "./storage/league-storage";
import {
  getMatchLiveSnapshot,
  getPlayerStatsForCompetition,
  getPublicPlayerBySlug,
  getPublicTeamBySlug,
  getSeasonFixtures,
  getStandingsForCompetition,
  listAllActivePlayers,
  listCompetitionMatches,
  listLiveMatchSummaries,
  listPublicCompetitions,
  listPublicSeasons,
  listSquadRostersForSeason,
  listTeamsWithSeasonCompetitions,
  resolvePublicContext,
  resolveSeasonBySlug,
  type PublicContext,
  type PublicMatch,
  type PublicPlayer,
  type PublicPlayerProfile,
  type PublicSeason,
  type PublicTeamProfile,
  type PlayerStatsViewRow,
  type SeasonFixtures,
  type StandingsTeamRow,
  type TeamRoster,
  type LiveMatchSnapshot,
  type LiveMatchSummary,
} from "./lib/public-data";
import { versionedCrestUrl } from "./lib/crests";
import { parsePositiveInteger } from "./lib/validation";

export { createEmDashLeagueStorage } from "./storage/em-dash-storage";
export { PLUGIN_ID, PLUGIN_VERSION } from "./storage/schema";
export { seedSampleLeague } from "./seed";
export * from "./lib/public-data";
export * from "./lib/geo";
export * from "./lib/validation";
export * from "./lib/crests";
export * from "./lib/legacy-routes";
export * from "./lib/live-timeline";
export * from "./lib/export/csv";
export * from "./lib/export/tables";
export * from "./lib/export/ics";
export * from "./lib/paths";
export type { LeagueStorage } from "./storage/league-storage";

/**
 * Read the plugin's persisted settings from EmDash. Defaults are applied by
 * the plugin because EmDash does not materialize schema defaults.
 */
export async function loadEmDashPluginSettings(): Promise<ResolvedPluginSettings> {
  const { getPluginSettings } = await import("emdash");
  const values = await getPluginSettings(PLUGIN_ID);
  return resolvePluginSettings(values);
}

export async function loadLeagueBranding(): Promise<{
  leagueCrestUrl: string | null;
  leagueCrestMediaId: string | null;
}> {
  const settings = await loadEmDashPluginSettings();
  return {
    leagueCrestUrl: settings.leagueCrestUrl,
    leagueCrestMediaId: settings.leagueCrestMediaId,
  };
}

async function loadRuntime(storage?: LeagueStorage) {
  const [resolvedStorage, settings] = await Promise.all([
    storage ? Promise.resolve(storage) : createEmDashLeagueStorage(),
    loadEmDashPluginSettings(),
  ]);
  return { storage: resolvedStorage, settings };
}

export const TABLE_COLUMN_KEYS = [
  "played",
  "won",
  "drawn",
  "lost",
  "goals_for",
  "goals_against",
  "goal_difference",
  "points",
  "clean_sheets",
  "form",
] as const;

export interface TablePageData {
  context: PublicContext;
  standings: StandingsTeamRow[];
  /** Undefined means all columns are selected. */
  selectedColumns?: string[];
}

export async function loadTablePage(
  url: URL,
  storage?: LeagueStorage,
): Promise<TablePageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  const standings =
    context.season && context.competition
      ? await getStandingsForCompetition(
          resolvedStorage,
          context.season,
          context.competition,
        )
      : [];
  let selectedColumns: string[] | undefined;
  if (url.searchParams.has("columns_submitted")) {
    const keys = new Set<string>(TABLE_COLUMN_KEYS);
    selectedColumns = url.searchParams
      .getAll("columns")
      .filter((key) => keys.has(key));
  }
  return { context, standings, selectedColumns };
}

export interface FixturesPageData {
  seasons: PublicSeason[];
  season: PublicSeason | null;
  fixtures: SeasonFixtures;
}

export async function loadFixturesPage(
  url: URL,
  storage?: LeagueStorage,
): Promise<FixturesPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const seasons = await listPublicSeasons(resolvedStorage);
  const season = await resolveSeasonBySlug(
    resolvedStorage,
    url.searchParams.get("season"),
    settings,
  );
  const fixtures = await getSeasonFixtures(
    resolvedStorage,
    season,
    url.searchParams.get("team"),
    url.searchParams.get("opponent"),
  );
  return { seasons, season, fixtures };
}

export interface TeamsPageData {
  context: PublicContext;
  teams: Awaited<ReturnType<typeof listTeamsWithSeasonCompetitions>>;
}

export async function loadTeamsPage(
  url: URL,
  storage?: LeagueStorage,
): Promise<TeamsPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  const teams = await listTeamsWithSeasonCompetitions(
    resolvedStorage,
    context.season?.id ?? null,
  );
  return { context, teams };
}

export interface TeamProfilePageData {
  profile: PublicTeamProfile | null;
  context: PublicContext;
}

export async function loadTeamProfilePage(
  slug: string,
  url: URL,
  storage?: LeagueStorage,
): Promise<TeamProfilePageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  const profile = await getPublicTeamBySlug(
    resolvedStorage,
    slug,
    context.season?.id ?? null,
  );
  return { profile, context };
}

export interface PlayersPageData {
  context: PublicContext;
  rosters: TeamRoster[];
  activePlayers: PublicPlayer[];
}

export async function loadPlayersPage(
  url: URL,
  storage?: LeagueStorage,
): Promise<PlayersPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  const [rosters, activePlayers] = await Promise.all([
    listSquadRostersForSeason(resolvedStorage, context.season?.id ?? null),
    listAllActivePlayers(resolvedStorage),
  ]);
  return {
    context,
    rosters: rosters.filter((entry) => entry.members.length > 0),
    activePlayers,
  };
}

export async function loadPlayerProfilePage(
  slug: string,
  storage?: LeagueStorage,
): Promise<PublicPlayerProfile | null> {
  const resolvedStorage = storage ?? (await createEmDashLeagueStorage());
  return getPublicPlayerBySlug(resolvedStorage, slug);
}

/**
 * Resolve a team's versioned crest media URL for legacy `/crests/<id>`
 * redirects. Returns null when the team or crest does not exist.
 */
export async function loadTeamCrestUrl(
  teamIdParam: string | undefined,
  storage?: LeagueStorage,
): Promise<string | null> {
  const teamId = parsePositiveInteger(teamIdParam ?? "");
  if (teamId === null) {
    return null;
  }
  const resolvedStorage = storage ?? (await createEmDashLeagueStorage());
  const team = await resolvedStorage.teams.get(String(teamId));
  if (!team) {
    return null;
  }
  return versionedCrestUrl(team.crest_url, team.crest_updated_at);
}

export interface PlayerStatsPageData {
  context: PublicContext;
  rows: PlayerStatsViewRow[];
}

export async function loadPlayerStatsPage(
  url: URL,
  storage?: LeagueStorage,
): Promise<PlayerStatsPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  const rows =
    context.season && context.competition
      ? await getPlayerStatsForCompetition(
          resolvedStorage,
          context.season,
          context.competition,
        )
      : [];
  return { context, rows };
}

export interface TeamStatsPageData {
  context: PublicContext;
  standings: StandingsTeamRow[];
  completedMatches: PublicMatch[];
}

export async function loadTeamStatsPage(
  url: URL,
  storage?: LeagueStorage,
): Promise<TeamStatsPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  const [standings, allMatches] =
    context.season && context.competition
      ? await Promise.all([
          getStandingsForCompetition(
            resolvedStorage,
            context.season,
            context.competition,
          ),
          listCompetitionMatches(resolvedStorage, context.competition.id),
        ])
      : [[], []];
  return {
    context,
    standings,
    completedMatches: allMatches.filter(
      (match) => match.status === "completed",
    ),
  };
}

export interface LiveIndexPageData {
  liveMatches: LiveMatchSummary[];
}

export async function loadLiveIndexPage(
  storage?: LeagueStorage,
): Promise<LiveIndexPageData> {
  const resolvedStorage = storage ?? (await createEmDashLeagueStorage());
  return { liveMatches: await listLiveMatchSummaries(resolvedStorage) };
}

export interface LiveMatchPageData {
  snapshot: LiveMatchSnapshot | null;
  refreshSeconds: number;
}

export async function loadLiveMatchPage(
  matchIdParam: string | undefined,
  storage?: LeagueStorage,
): Promise<LiveMatchPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const matchId = parsePositiveInteger(matchIdParam ?? "");
  const snapshot =
    matchId === null
      ? null
      : await getMatchLiveSnapshot(resolvedStorage, matchId);
  return { snapshot, refreshSeconds: settings.liveRefreshSeconds };
}

export interface ContextPageData {
  context: PublicContext;
  competitions?: Awaited<ReturnType<typeof listPublicCompetitions>>;
}

/** Load just the season/competition selector context for custom theme pages. */
export async function loadPublicContext(
  url: URL,
  storage?: LeagueStorage,
): Promise<ContextPageData> {
  const { storage: resolvedStorage, settings } = await loadRuntime(storage);
  const context = await resolvePublicContext(resolvedStorage, url, settings);
  return { context };
}

export interface StorageIndexSyncRuntime {
  ensureStorageIndexesSynced?(pluginId?: string): Promise<boolean>;
  runScheduledTasks?(): Promise<unknown>;
}

/**
 * Materialize the plugin's declared storage indexes (including unique
 * indexes) immediately instead of waiting for the next EmDash scheduled
 * maintenance tick. EmDash 1.8+ exposes `ensureStorageIndexesSynced`; on
 * EmDash 1.x versions without it this falls back to a scheduled maintenance
 * run (which also syncs indexes). Pass a runtime from `withEmDashRuntime()` or
 * omit it to resolve the host runtime from `emdash/middleware`.
 */
export async function syncLeagueStorageIndexes(
  runtime?: StorageIndexSyncRuntime,
): Promise<boolean> {
  let resolved: StorageIndexSyncRuntime | undefined = runtime;
  if (!resolved) {
    const { withEmDashRuntime } = await import("emdash/middleware");
    resolved = (await withEmDashRuntime(
      (hostRuntime) => hostRuntime as unknown as StorageIndexSyncRuntime,
    )) as StorageIndexSyncRuntime;
  }
  if (typeof resolved.ensureStorageIndexesSynced === "function") {
    return resolved.ensureStorageIndexesSynced(PLUGIN_ID);
  }
  if (typeof resolved.runScheduledTasks === "function") {
    await resolved.runScheduledTasks();
    return true;
  }
  return false;
}
