import {
  definePluginRoute,
  type PluginRouteDefinition,
  type RouteContext,
  type StorageCollection,
} from "emdash";
import { getAll } from "../storage/league-storage";
import {
  getLeagueStorage,
  type LeagueStorage,
} from "../storage/league-storage";
import {
  MutationError,
  createBoxScore,
  createCompetition,
  createMatch,
  createPlayer,
  createRosterEntry,
  createSeason,
  createTeam,
  createVenue,
  deleteBoxScore,
  deleteCompetition,
  deleteMatch,
  deletePlayer,
  deleteRosterEntry,
  deleteSeason,
  deleteTeam,
  deleteVenue,
  listBoxScores,
  listCompetitions,
  listMatches,
  listPlayers,
  listRosterEntries,
  listSeasons,
  listTeams,
  listVenues,
  updateBoxScore,
  updateCompetition,
  updateMatch,
  updatePlayer,
  updateRosterEntry,
  updateSeason,
  updateTeam,
  updateVenue,
  addLiveEvent,
  cancelLiveMatch,
  finishLiveMatch,
  getLiveConsoleState,
  startLiveMatch,
  undoLiveEvent,
  type MutationContext,
} from "../mutations";

type AdminContext = RouteContext<unknown>;

/**
 * EmDash's `plugins:read` permission starts at the Editor role (level 40),
 * allowing Editors and Admins to manage league data while keeping the
 * generated settings form under EmDash's Admin-only `plugins:manage`.
 */
const ADMIN_ROUTE_PERMISSION = "plugins:read" as const;

function storageFor(ctx: AdminContext): LeagueStorage {
  return getLeagueStorage(
    ctx.storage as unknown as Record<string, StorageCollection>,
  );
}

function mutationContext(ctx: AdminContext): MutationContext {
  return {
    storage: storageFor(ctx),
    kv: ctx.kv,
  };
}

export interface AdminMutationErrorResult {
  ok: false;
  error: {
    code: MutationError["code"];
    message: string;
    errors?: string[];
  };
}

/**
 * EmDash wraps native plugin route failures in its own error envelope, but
 * `PluginRouteError` instances thrown from a separately bundled plugin package
 * do not always share a class identity with the host's handler. Return domain
 * errors as an explicit application envelope instead; the admin client
 * detects `ok: false` and shows the message.
 */
async function runMutation<T>(
  fn: () => Promise<T> | T,
): Promise<T | AdminMutationErrorResult> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof MutationError) {
      return {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.errors ? { errors: error.errors } : {}),
        },
      };
    }
    throw error;
  }
}

function adminGetRoute(
  handler: (ctx: AdminContext) => Promise<unknown>,
): PluginRouteDefinition<"none"> {
  return definePluginRoute({
    methods: ["GET"],
    permission: ADMIN_ROUTE_PERMISSION,
    request: { body: "none" },
    handler: (ctx) => runMutation(() => handler(ctx)),
  });
}

function adminPostRoute(
  handler: (ctx: AdminContext) => Promise<unknown>,
): PluginRouteDefinition<"json"> {
  return definePluginRoute({
    methods: ["POST"],
    permission: ADMIN_ROUTE_PERMISSION,
    request: { body: "json" },
    handler: (ctx) => runMutation(() => handler(ctx)),
  });
}

export const adminRoutes: Record<
  string,
  PluginRouteDefinition<"none"> | PluginRouteDefinition<"json">
> = {
  "admin/seasons/list": adminGetRoute(async (ctx) => ({
    seasons: await listSeasons(mutationContext(ctx)),
  })),
  "admin/seasons/create": adminPostRoute(async (ctx) => ({
    season: await createSeason(mutationContext(ctx), ctx.input),
  })),
  "admin/seasons/update": adminPostRoute(async (ctx) => ({
    season: await updateSeason(mutationContext(ctx), ctx.input),
  })),
  "admin/seasons/delete": adminPostRoute(async (ctx) =>
    deleteSeason(mutationContext(ctx), ctx.input),
  ),

  "admin/competitions/list": adminGetRoute(async (ctx) => ({
    competitions: await listCompetitions(mutationContext(ctx)),
  })),
  "admin/competitions/create": adminPostRoute(async (ctx) => ({
    competition: await createCompetition(mutationContext(ctx), ctx.input),
  })),
  "admin/competitions/update": adminPostRoute(async (ctx) => ({
    competition: await updateCompetition(mutationContext(ctx), ctx.input),
  })),
  "admin/competitions/delete": adminPostRoute(async (ctx) =>
    deleteCompetition(mutationContext(ctx), ctx.input),
  ),

  "admin/venues/list": adminGetRoute(async (ctx) => ({
    venues: await listVenues(mutationContext(ctx)),
  })),
  "admin/venues/create": adminPostRoute(async (ctx) => ({
    venue: await createVenue(mutationContext(ctx), ctx.input),
  })),
  "admin/venues/update": adminPostRoute(async (ctx) => ({
    venue: await updateVenue(mutationContext(ctx), ctx.input),
  })),
  "admin/venues/delete": adminPostRoute(async (ctx) =>
    deleteVenue(mutationContext(ctx), ctx.input),
  ),

  "admin/teams/list": adminGetRoute(async (ctx) => ({
    teams: await listTeams(mutationContext(ctx)),
  })),
  "admin/teams/create": adminPostRoute(async (ctx) => ({
    team: await createTeam(mutationContext(ctx), ctx.input),
  })),
  "admin/teams/update": adminPostRoute(async (ctx) => ({
    team: await updateTeam(mutationContext(ctx), ctx.input),
  })),
  "admin/teams/delete": adminPostRoute(async (ctx) =>
    deleteTeam(mutationContext(ctx), ctx.input),
  ),

  "admin/players/list": adminGetRoute(async (ctx) => ({
    players: await listPlayers(mutationContext(ctx)),
  })),
  "admin/players/create": adminPostRoute(async (ctx) => ({
    player: await createPlayer(mutationContext(ctx), ctx.input),
  })),
  "admin/players/update": adminPostRoute(async (ctx) => ({
    player: await updatePlayer(mutationContext(ctx), ctx.input),
  })),
  "admin/players/delete": adminPostRoute(async (ctx) =>
    deletePlayer(mutationContext(ctx), ctx.input),
  ),

  "admin/rosters/list": adminGetRoute(async (ctx) => ({
    entries: await listRosterEntries(mutationContext(ctx)),
  })),
  "admin/rosters/create": adminPostRoute(async (ctx) => ({
    entry: await createRosterEntry(mutationContext(ctx), ctx.input),
  })),
  "admin/rosters/update": adminPostRoute(async (ctx) => ({
    entry: await updateRosterEntry(mutationContext(ctx), ctx.input),
  })),
  "admin/rosters/delete": adminPostRoute(async (ctx) =>
    deleteRosterEntry(mutationContext(ctx), ctx.input),
  ),

  "admin/box-scores/list": adminGetRoute(async (ctx) => ({
    scores: await listBoxScores(mutationContext(ctx)),
  })),
  "admin/box-scores/create": adminPostRoute(async (ctx) => ({
    score: await createBoxScore(mutationContext(ctx), ctx.input),
  })),
  "admin/box-scores/update": adminPostRoute(async (ctx) => ({
    score: await updateBoxScore(mutationContext(ctx), ctx.input),
  })),
  "admin/box-scores/delete": adminPostRoute(async (ctx) =>
    deleteBoxScore(mutationContext(ctx), ctx.input),
  ),

  "admin/media/list": adminGetRoute(async (ctx) => {
    if (!ctx.media) return { media: [] };
    const result = await ctx.media.list({ limit: 100 });
    return {
      media: result.items.map((item) => ({
        id: item.id,
        filename: item.filename,
        url: item.url,
        mimeType: item.mimeType,
      })),
    };
  }),

  "admin/live/state": adminPostRoute(async (ctx) => ({
    snapshot: await getLiveConsoleState(mutationContext(ctx), ctx.input),
  })),
  "admin/live/start": adminPostRoute(async (ctx) => ({
    live: await startLiveMatch(mutationContext(ctx), ctx.input),
  })),
  "admin/live/event": adminPostRoute(async (ctx) =>
    addLiveEvent(mutationContext(ctx), ctx.input),
  ),
  "admin/live/undo": adminPostRoute(async (ctx) =>
    undoLiveEvent(mutationContext(ctx), ctx.input),
  ),
  "admin/live/finish": adminPostRoute(async (ctx) => ({
    match: await finishLiveMatch(mutationContext(ctx), ctx.input),
  })),
  "admin/live/cancel": adminPostRoute(async (ctx) =>
    cancelLiveMatch(mutationContext(ctx), ctx.input),
  ),

  "admin/matches/list": adminGetRoute(async (ctx) => {
    const mutation = mutationContext(ctx);
    const [matches, liveMatches] = await Promise.all([
      listMatches(mutation),
      getAll(mutation.storage.live_matches),
    ]);
    return {
      matches,
      live_match_ids: liveMatches.map((live) => live.match_id),
    };
  }),
  "admin/matches/create": adminPostRoute(async (ctx) => ({
    match: await createMatch(mutationContext(ctx), ctx.input),
  })),
  "admin/matches/update": adminPostRoute(async (ctx) => ({
    match: await updateMatch(mutationContext(ctx), ctx.input),
  })),
  "admin/matches/delete": adminPostRoute(async (ctx) =>
    deleteMatch(mutationContext(ctx), ctx.input),
  ),
};
