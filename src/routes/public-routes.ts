import {
  definePluginRoute,
  type PluginRouteDefinition,
  type RouteContext,
  type StorageCollection,
} from "emdash";
import type { PluginResponse, PluginRouteQuery } from "emdash/plugin";
import { exportFilename } from "../lib/export/csv";
import { buildFixturesIcs } from "../lib/export/ics";
import {
  fixturesToCsv,
  playerStatsToCsv,
  standingsToCsv,
  teamStatsToCsv,
} from "../lib/export/tables";
import {
  getMatchLiveSnapshot,
  getPlayerStatsForCompetition,
  getSeasonFixtures,
  getStandingsForCompetition,
  listCompetitionMatches,
  resolvePublicContext,
  resolveSeasonBySlug,
} from "../lib/public-data";
import { readThroughCache } from "../lib/read-cache";
import { parsePositiveInteger } from "../lib/validation";
import { PLUGIN_ID, PLUGIN_VERSION } from "../storage/schema";
import {
  getLeagueStorage,
  type LeagueStorage,
} from "../storage/league-storage";
import { readPluginSettings, type ResolvedPluginSettings } from "../settings";
import {
  rawCalendarResponse,
  rawCsvResponse,
  rawJsonResponse,
  rawTextResponse,
} from "./responses";

type PublicContext = RouteContext<PluginRouteQuery>;

const PUBLIC_CACHE = "public, max-age=60";
const LIVE_CACHE = "no-store";

function storageFor(ctx: PublicContext): LeagueStorage {
  return getLeagueStorage(
    ctx.storage as unknown as Record<string, StorageCollection>,
  );
}

function queryOptions(settings: ResolvedPluginSettings): {
  defaultSeasonSlug: string | null;
  defaultCompetitionSlug: string | null;
} {
  return {
    defaultSeasonSlug: settings.defaultSeasonSlug,
    defaultCompetitionSlug: settings.defaultCompetitionSlug,
  };
}

function notFoundJson(message: string): PluginResponse {
  return rawJsonResponse({ error: message }, 404, {
    "cache-control": "no-store",
  });
}

function notFoundText(message: string): PluginResponse {
  return rawTextResponse(message, 404, { "cache-control": "no-store" });
}

async function loadCompetitionContext(ctx: PublicContext) {
  const storage = storageFor(ctx);
  const settings = await readPluginSettings(ctx.settings);
  const context = await resolvePublicContext(
    storage,
    new URL(ctx.request.url),
    queryOptions(settings),
  );
  return { storage, context };
}

async function handleStandings(ctx: PublicContext): Promise<PluginResponse> {
  const { storage, context } = await loadCompetitionContext(ctx);
  if (!context.season || !context.competition) {
    return notFoundJson("No competition data is available.");
  }
  const standings = await getStandingsForCompetition(
    storage,
    context.season,
    context.competition,
  );
  return rawJsonResponse({
    season: {
      name: context.season.name,
      slug: context.season.slug,
      isCurrent: context.season.is_current === 1,
    },
    competition: {
      name: context.competition.name,
      slug: context.competition.slug,
      kind: context.competition.kind,
    },
    scoring: {
      win: context.season.points_win,
      draw: context.season.points_draw,
      loss: context.season.points_loss,
    },
    standings,
  });
}

async function handlePlayerStats(ctx: PublicContext): Promise<PluginResponse> {
  const { storage, context } = await loadCompetitionContext(ctx);
  if (!context.season || !context.competition) {
    return notFoundJson("No competition data is available.");
  }
  const players = await getPlayerStatsForCompetition(
    storage,
    context.season,
    context.competition,
  );
  return rawJsonResponse({
    season: { name: context.season.name, slug: context.season.slug },
    competition: {
      name: context.competition.name,
      slug: context.competition.slug,
      kind: context.competition.kind,
    },
    players,
  });
}

async function handleTeamStats(ctx: PublicContext): Promise<PluginResponse> {
  const { storage, context } = await loadCompetitionContext(ctx);
  if (!context.season || !context.competition) {
    return notFoundJson("No competition data is available.");
  }
  const [teams, matches] = await Promise.all([
    getStandingsForCompetition(storage, context.season, context.competition),
    listCompetitionMatches(storage, context.competition.id),
  ]);
  return rawJsonResponse({
    season: { name: context.season.name, slug: context.season.slug },
    competition: {
      name: context.competition.name,
      slug: context.competition.slug,
      kind: context.competition.kind,
    },
    teams,
    results: matches.filter((match) => match.status === "completed"),
  });
}

async function handleFixtures(ctx: PublicContext): Promise<PluginResponse> {
  const storage = storageFor(ctx);
  const settings = await readPluginSettings(ctx.settings);
  const url = new URL(ctx.request.url);
  const season = await resolveSeasonBySlug(
    storage,
    url.searchParams.get("season"),
    queryOptions(settings),
  );
  if (!season) {
    return notFoundJson("No season data is available.");
  }
  const fixtures = await getSeasonFixtures(
    storage,
    season,
    url.searchParams.get("team"),
    url.searchParams.get("opponent"),
  );
  return rawJsonResponse({
    season: {
      name: season.name,
      slug: season.slug,
      isCurrent: season.is_current === 1,
    },
    filters: {
      team: fixtures.team?.slug ?? null,
      opponent: fixtures.opponent?.slug ?? null,
    },
    matches: fixtures.matches,
  });
}

async function handleStandingsCsv(ctx: PublicContext): Promise<PluginResponse> {
  const { storage, context } = await loadCompetitionContext(ctx);
  if (!context.season || !context.competition) {
    return notFoundText("No competition data is available.");
  }
  const rows = await getStandingsForCompetition(
    storage,
    context.season,
    context.competition,
  );
  return rawCsvResponse(
    standingsToCsv(rows),
    exportFilename("standings", [
      context.season.slug,
      context.competition.slug,
    ]),
  );
}

async function handleFixturesCsv(ctx: PublicContext): Promise<PluginResponse> {
  const storage = storageFor(ctx);
  const settings = await readPluginSettings(ctx.settings);
  const url = new URL(ctx.request.url);
  const season = await resolveSeasonBySlug(
    storage,
    url.searchParams.get("season"),
    queryOptions(settings),
  );
  if (!season) {
    return notFoundText("No season data is available.");
  }
  const fixtures = await getSeasonFixtures(
    storage,
    season,
    url.searchParams.get("team"),
    url.searchParams.get("opponent"),
  );
  const contextParts = [
    season.slug,
    fixtures.team?.slug,
    fixtures.opponent?.slug,
  ].filter((part): part is string => Boolean(part));
  return rawCsvResponse(
    fixturesToCsv(fixtures.matches),
    exportFilename("fixtures", contextParts),
  );
}

async function handlePlayerStatsCsv(
  ctx: PublicContext,
): Promise<PluginResponse> {
  const { storage, context } = await loadCompetitionContext(ctx);
  if (!context.season || !context.competition) {
    return notFoundText("No competition data is available.");
  }
  const rows = await getPlayerStatsForCompetition(
    storage,
    context.season,
    context.competition,
  );
  return rawCsvResponse(
    playerStatsToCsv(rows),
    exportFilename("player-stats", [
      context.season.slug,
      context.competition.slug,
    ]),
  );
}

async function handleTeamStatsCsv(ctx: PublicContext): Promise<PluginResponse> {
  const { storage, context } = await loadCompetitionContext(ctx);
  if (!context.season || !context.competition) {
    return notFoundText("No competition data is available.");
  }
  const rows = await getStandingsForCompetition(
    storage,
    context.season,
    context.competition,
  );
  return rawCsvResponse(
    teamStatsToCsv(rows),
    exportFilename("team-stats", [
      context.season.slug,
      context.competition.slug,
    ]),
  );
}

async function handleFixturesIcs(ctx: PublicContext): Promise<PluginResponse> {
  const storage = storageFor(ctx);
  const settings = await readPluginSettings(ctx.settings);
  const url = new URL(ctx.request.url);
  const season = await resolveSeasonBySlug(
    storage,
    url.searchParams.get("season"),
    queryOptions(settings),
  );
  if (!season) {
    return notFoundText("No season data is available.");
  }
  const fixtures = await getSeasonFixtures(
    storage,
    season,
    url.searchParams.get("team"),
    url.searchParams.get("opponent"),
  );
  return rawCalendarResponse(buildFixturesIcs(season, fixtures.matches));
}

async function handleBranding(ctx: PublicContext): Promise<PluginResponse> {
  const settings = await readPluginSettings(ctx.settings);
  return rawJsonResponse({
    leagueCrestUrl: settings.leagueCrestUrl,
    leagueCrestMediaId: settings.leagueCrestMediaId,
  });
}

async function handleLive(ctx: PublicContext): Promise<PluginResponse> {
  const storage = storageFor(ctx);
  const url = new URL(ctx.request.url);
  const matchId = parsePositiveInteger(url.searchParams.get("matchId") ?? "");
  if (matchId === null) {
    return notFoundJson("Match not found.");
  }
  const snapshot = await getMatchLiveSnapshot(storage, matchId);
  if (!snapshot) {
    return notFoundJson("Match not found.");
  }
  return rawJsonResponse(snapshot, 200, { "cache-control": "no-store" });
}

function publicGetRoute(
  handler: (ctx: PublicContext) => Promise<PluginResponse>,
  cacheControl = PUBLIC_CACHE,
  options: { cacheTtlMs?: number; cacheable?: boolean } = {},
): PluginRouteDefinition<"none"> {
  const cacheable = options.cacheable ?? true;
  const cacheTtlMs = options.cacheTtlMs ?? 60_000;
  return definePluginRoute({
    methods: ["GET"],
    public: true,
    request: { body: "none" },
    response: "raw",
    cacheControl,
    handler: async (ctx) => {
      if (!cacheable) {
        return handler(ctx);
      }
      const url = new URL(ctx.request.url);
      return readThroughCache(
        ctx.kv,
        `public:${url.pathname}${url.search}`,
        cacheTtlMs,
        () => handler(ctx),
        (response) => (response as PluginResponse).status === 200,
      );
    },
  });
}

async function handleStatus(ctx: PublicContext): Promise<unknown> {
  const settings = await readPluginSettings(ctx.settings);
  return {
    ok: true,
    pluginId: PLUGIN_ID,
    version: PLUGIN_VERSION,
    settings,
  };
}

export const publicRoutes: Record<
  string,
  PluginRouteDefinition<"none"> | PluginRouteDefinition<"json">
> = {
  standings: publicGetRoute(handleStandings),
  "player-stats": publicGetRoute(handlePlayerStats),
  "team-stats": publicGetRoute(handleTeamStats),
  fixtures: publicGetRoute(handleFixtures),
  "csv/standings": publicGetRoute(handleStandingsCsv),
  "csv/fixtures": publicGetRoute(handleFixturesCsv),
  "csv/player-stats": publicGetRoute(handlePlayerStatsCsv),
  "csv/team-stats": publicGetRoute(handleTeamStatsCsv),
  "ics/fixtures": publicGetRoute(handleFixturesIcs, "public, max-age=300", {
    cacheTtlMs: 300_000,
  }),
  branding: publicGetRoute(handleBranding, PUBLIC_CACHE),
  live: publicGetRoute(handleLive, LIVE_CACHE, { cacheable: false }),
  status: definePluginRoute({
    methods: ["GET"],
    permission: "plugins:read",
    request: { body: "none" },
    handler: handleStatus,
  }),
};
