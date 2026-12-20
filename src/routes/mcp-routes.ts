import {
  definePluginRoute,
  PluginRouteError,
  type PluginRouteDefinition,
  type RouteContext,
  type StorageCollection,
} from "emdash";
import { z } from "zod";
import {
  getPlayerStatsForCompetition,
  getSeasonFixtures,
  getStandingsForCompetition,
  listAllActivePlayers,
  listLiveMatchSummaries,
  listPublicTeams,
  resolvePublicContext,
  resolveSeasonBySlug,
} from "../lib/public-data";
import { getAll } from "../storage/league-storage";
import {
  getLeagueStorage,
  type LeagueStorage,
} from "../storage/league-storage";
import { readPluginSettings } from "../settings";
import {
  MutationError,
  createMatch,
  updateMatch,
  type MutationContext,
} from "../mutations";
import { PLUGIN_ID, PLUGIN_VERSION } from "../storage/schema";

type McpContext = RouteContext<unknown>;

function storageFor(ctx: McpContext): LeagueStorage {
  return getLeagueStorage(
    ctx.storage as unknown as Record<string, StorageCollection>,
  );
}

function mutationContext(ctx: McpContext): MutationContext {
  return { storage: storageFor(ctx), kv: ctx.kv };
}

function asRouteError(error: MutationError): PluginRouteError {
  const status =
    error.code === "NOT_FOUND" ? 404 : error.code === "CONFLICT" ? 409 : 400;
  return new PluginRouteError(
    error.code,
    error.message,
    status,
    error.errors ? { errors: error.errors } : undefined,
  );
}

function handleMcp(
  handler: (ctx: McpContext) => Promise<unknown>,
): (ctx: McpContext) => Promise<unknown> {
  return async (ctx) => {
    try {
      return await handler(ctx);
    } catch (error) {
      if (error instanceof MutationError) {
        throw asRouteError(error);
      }
      throw error;
    }
  };
}

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    throw PluginRouteError.badRequest(
      `Invalid input: ${result.error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  return result.data;
}

const optionalSlug = z.string().trim().min(1).optional();
const positiveInt = z.number().int().positive();
const nonNegativeInt = z.number().int().min(0);

export const mcpToolInputs = {
  summary: z.object({}).strict(),
  standings: z
    .object({
      season: optionalSlug,
      competition: optionalSlug,
    })
    .strict(),
  fixtures: z
    .object({
      season: optionalSlug,
      team: optionalSlug,
      opponent: optionalSlug,
    })
    .strict(),
  playerStats: z
    .object({
      season: optionalSlug,
      competition: optionalSlug,
    })
    .strict(),
  liveMatches: z.object({}).strict(),
  listPlayers: z.object({}).strict(),
  scheduleFixture: z
    .object({
      competition_id: positiveInt,
      home_team_id: positiveInt,
      away_team_id: positiveInt,
      kickoff_at: z.string().trim().min(1),
      matchweek: positiveInt.optional(),
      venue_id: positiveInt.optional(),
      notes: z.string().max(1000).optional(),
    })
    .strict(),
  recordMatchResult: z
    .object({
      match_id: positiveInt,
      home_score: nonNegativeInt,
      away_score: nonNegativeInt,
      notes: z.string().max(1000).optional(),
    })
    .strict(),
};

function mcpPostRoute(
  handler: (ctx: McpContext) => Promise<unknown>,
): PluginRouteDefinition<"json"> {
  return definePluginRoute({
    methods: ["POST"],
    permission: "plugins:read",
    request: { body: "json" },
    handler: handleMcp(handler),
  });
}

export const mcpRoutes: Record<string, PluginRouteDefinition<"json">> = {
  "mcp/summary": mcpPostRoute(async (ctx) => {
    parseInput(mcpToolInputs.summary, ctx.input);
    const storage = storageFor(ctx);
    const settings = await readPluginSettings(ctx.settings);
    const context = await resolvePublicContext(
      storage,
      new URL("https://plugin.local/summary"),
      settings,
    );
    const [teams, activePlayers, liveMatches] = await Promise.all([
      listPublicTeams(storage),
      listAllActivePlayers(storage),
      listLiveMatchSummaries(storage),
    ]);
    return {
      plugin: { id: PLUGIN_ID, version: PLUGIN_VERSION },
      season: context.season,
      competition: context.competition,
      seasons: context.seasons,
      competitions: context.competitions,
      teams,
      activePlayers: activePlayers.length,
      liveMatches,
    };
  }),
  "mcp/standings": mcpPostRoute(async (ctx) => {
    const input = parseInput(mcpToolInputs.standings, ctx.input);
    const storage = storageFor(ctx);
    const settings = await readPluginSettings(ctx.settings);
    const url = new URL("https://plugin.local/standings");
    if (input.season) url.searchParams.set("season", input.season);
    if (input.competition) {
      url.searchParams.set("competition", input.competition);
    }
    const context = await resolvePublicContext(storage, url, settings);
    if (!context.season || !context.competition) {
      throw PluginRouteError.notFound("No competition data is available.");
    }
    const standings = await getStandingsForCompetition(
      storage,
      context.season,
      context.competition,
    );
    return {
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
    };
  }),
  "mcp/fixtures": mcpPostRoute(async (ctx) => {
    const input = parseInput(mcpToolInputs.fixtures, ctx.input);
    const storage = storageFor(ctx);
    const settings = await readPluginSettings(ctx.settings);
    const season = await resolveSeasonBySlug(
      storage,
      input.season ?? null,
      settings,
    );
    if (!season) {
      throw PluginRouteError.notFound("No season data is available.");
    }
    const fixtures = await getSeasonFixtures(
      storage,
      season,
      input.team ?? null,
      input.opponent ?? null,
    );
    return {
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
    };
  }),
  "mcp/player-stats": mcpPostRoute(async (ctx) => {
    const input = parseInput(mcpToolInputs.playerStats, ctx.input);
    const storage = storageFor(ctx);
    const settings = await readPluginSettings(ctx.settings);
    const url = new URL("https://plugin.local/player-stats");
    if (input.season) url.searchParams.set("season", input.season);
    if (input.competition) {
      url.searchParams.set("competition", input.competition);
    }
    const context = await resolvePublicContext(storage, url, settings);
    if (!context.season || !context.competition) {
      throw PluginRouteError.notFound("No competition data is available.");
    }
    const players = await getPlayerStatsForCompetition(
      storage,
      context.season,
      context.competition,
    );
    return {
      season: { name: context.season.name, slug: context.season.slug },
      competition: {
        name: context.competition.name,
        slug: context.competition.slug,
        kind: context.competition.kind,
      },
      players,
    };
  }),
  "mcp/live-matches": mcpPostRoute(async (ctx) => {
    parseInput(mcpToolInputs.liveMatches, ctx.input);
    return {
      liveMatches: await listLiveMatchSummaries(storageFor(ctx)),
    };
  }),
  "mcp/list-players": mcpPostRoute(async (ctx) => {
    parseInput(mcpToolInputs.listPlayers, ctx.input);
    const players = await getAll(storageFor(ctx).players, {
      orderBy: { last_name: "asc" },
    });
    return {
      players: players.map((player) => ({
        id: player.id,
        name: player.display_name || `${player.first_name} ${player.last_name}`,
        slug: player.slug,
        position: player.position,
        nationality: player.nationality ?? null,
        active: player.is_active === 1,
        photoUrl: player.photo_consent === 1 ? player.photo_url : null,
      })),
    };
  }),
  "mcp/schedule-fixture": mcpPostRoute(async (ctx) => {
    const input = parseInput(mcpToolInputs.scheduleFixture, ctx.input);
    const match = await createMatch(mutationContext(ctx), {
      competition_id: String(input.competition_id),
      matchweek: input.matchweek === undefined ? "" : String(input.matchweek),
      home_team_id: String(input.home_team_id),
      away_team_id: String(input.away_team_id),
      venue_id: input.venue_id === undefined ? "" : String(input.venue_id),
      kickoff_at: input.kickoff_at,
      status: "scheduled",
      home_score: "",
      away_score: "",
      notes: input.notes ?? "",
    });
    return { match };
  }),
  "mcp/record-match-result": mcpPostRoute(async (ctx) => {
    const input = parseInput(mcpToolInputs.recordMatchResult, ctx.input);
    const mutation = mutationContext(ctx);
    const existing = await mutation.storage.matches.get(String(input.match_id));
    if (!existing) {
      throw PluginRouteError.notFound("Fixture not found.");
    }
    const live = await mutation.storage.live_matches.get(
      String(input.match_id),
    );
    if (live) {
      throw PluginRouteError.conflict(
        "Finish or cancel the live match before recording a final result.",
      );
    }
    const match = await updateMatch(mutation, {
      id: existing.id,
      competition_id: String(existing.competition_id),
      matchweek: existing.matchweek === null ? "" : String(existing.matchweek),
      home_team_id: String(existing.home_team_id),
      away_team_id: String(existing.away_team_id),
      venue_id: existing.venue_id === null ? "" : String(existing.venue_id),
      kickoff_at: existing.kickoff_at,
      status: "completed",
      home_score: String(input.home_score),
      away_score: String(input.away_score),
      notes: input.notes ?? existing.notes ?? "",
    });
    return { match };
  }),
};

export const mcpTools = {
  league_summary: {
    description:
      "Summarize the league: seasons, current competition, teams, active player count, and live matches.",
    route: "mcp/summary",
    input: mcpToolInputs.summary,
  },
  standings: {
    description:
      "Get competition standings for a season and competition slug (defaults follow plugin settings).",
    route: "mcp/standings",
    input: mcpToolInputs.standings,
  },
  fixtures: {
    description:
      "List fixtures and results, optionally filtered by season, team slug, and opponent slug.",
    route: "mcp/fixtures",
    input: mcpToolInputs.fixtures,
  },
  player_stats: {
    description:
      "Get season player statistics for a competition, ordered by goals, assists, and appearances.",
    route: "mcp/player-stats",
    input: mcpToolInputs.playerStats,
  },
  live_matches: {
    description: "List currently live matches with scores and timestamps.",
    route: "mcp/live-matches",
    input: mcpToolInputs.liveMatches,
  },
  list_players: {
    description:
      "List player profiles including nationality, position, active status, and consent-gated photo URL.",
    route: "mcp/list-players",
    input: mcpToolInputs.listPlayers,
  },
  schedule_fixture: {
    description:
      "Schedule a new fixture between two teams in an existing competition. Creates a scheduled fixture only; no result is recorded.",
    route: "mcp/schedule-fixture",
    input: mcpToolInputs.scheduleFixture,
  },
  record_match_result: {
    description:
      "Record a completed score for an existing non-live fixture. Fails if the match is currently live.",
    route: "mcp/record-match-result",
    input: mcpToolInputs.recordMatchResult,
    destructive: true,
  },
};
