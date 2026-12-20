import {
  definePluginRoute,
  type PluginRouteDefinition,
  type RouteContext,
  type StorageCollection,
} from "emdash";
import { exportFilename } from "../lib/export/csv";
import {
  fixturesToCsv,
  playerStatsToCsv,
  playersToCsv,
  rostersToCsv,
  standingsToCsv,
  teamsToCsv,
  venuesToCsv,
} from "../lib/export/tables";
import {
  getPlayerStatsForCompetition,
  getSeasonFixtures,
  getStandingsForCompetition,
  listCompetitionMatches,
  resolvePublicContext,
  resolveSeasonBySlug,
} from "../lib/public-data";
import {
  listPlayers,
  listRosterEntries,
  listTeams,
  listVenues,
} from "../mutations";
import { readPluginSettings } from "../settings";
import { getLeagueStorage } from "../storage/league-storage";
import { rawCsvResponse } from "./responses";

type Ctx = RouteContext<unknown>;

function storageFor(ctx: Ctx) {
  return getLeagueStorage(
    ctx.storage as unknown as Record<string, StorageCollection>,
  );
}

function mutation(ctx: Ctx) {
  return { storage: storageFor(ctx), kv: ctx.kv };
}

function exportRoute(
  handler: (ctx: Ctx) => Promise<ReturnType<typeof rawCsvResponse>>,
): PluginRouteDefinition<"none"> {
  return definePluginRoute({
    methods: ["GET"],
    permission: "plugins:read",
    request: { body: "none" },
    response: "raw",
    handler,
  });
}

async function contextFor(ctx: Ctx) {
  const storage = storageFor(ctx);
  const settings = await readPluginSettings(ctx.settings);
  const context = await resolvePublicContext(
    storage,
    new URL(ctx.request.url),
    settings,
  );
  return { storage, settings, context };
}

export const exportRoutes: Record<string, PluginRouteDefinition<"none">> = {
  "admin/export/standings": exportRoute(async (ctx) => {
    const { storage, context } = await contextFor(ctx);
    if (!context.season || !context.competition) {
      return rawCsvResponse(
        "No competition data is available.",
        "error.txt",
        404,
      );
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
  }),
  "admin/export/team-stats": exportRoute(async (ctx) => {
    const { storage, context } = await contextFor(ctx);
    if (!context.season || !context.competition) {
      return rawCsvResponse(
        "No competition data is available.",
        "error.txt",
        404,
      );
    }
    const rows = await getStandingsForCompetition(
      storage,
      context.season,
      context.competition,
    );
    return rawCsvResponse(
      standingsToCsv(rows),
      exportFilename("team-stats", [
        context.season.slug,
        context.competition.slug,
      ]),
    );
  }),
  "admin/export/player-stats": exportRoute(async (ctx) => {
    const { storage, context } = await contextFor(ctx);
    if (!context.season || !context.competition) {
      return rawCsvResponse(
        "No competition data is available.",
        "error.txt",
        404,
      );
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
  }),
  "admin/export/fixtures": exportRoute(async (ctx) => {
    const { storage, settings } = await contextFor(ctx);
    const url = new URL(ctx.request.url);
    const season = await resolveSeasonBySlug(
      storage,
      url.searchParams.get("season"),
      settings,
    );
    if (!season) {
      return rawCsvResponse("No season data is available.", "error.txt", 404);
    }
    const fixtures = await getSeasonFixtures(storage, season, null, null);
    const contextParts = [
      season.slug,
      fixtures.team?.slug,
      fixtures.opponent?.slug,
    ].filter((part): part is string => Boolean(part));
    return rawCsvResponse(
      fixturesToCsv(fixtures.matches),
      exportFilename("fixtures", contextParts),
    );
  }),
  "admin/export/rosters": exportRoute(async (ctx) => {
    const entries = await listRosterEntries(mutation(ctx));
    const storage = storageFor(ctx);
    const [seasons, teams, players] = await Promise.all([
      storage.seasons.query({ limit: 100 }),
      listTeams(mutation(ctx)),
      listPlayers(mutation(ctx)),
    ]);
    const seasonName = (id: number) =>
      seasons.items.find((item) => item.data.id === id)?.data.name ??
      `Season ${id}`;
    const teamName = (id: number) =>
      teams.find((t) => t.id === id)?.name ?? `Team ${id}`;
    const playerById = new Map(players.map((p) => [p.id, p]));
    const rows = entries.map((entry) => {
      const player = playerById.get(entry.player_id);
      return {
        seasonName: seasonName(entry.season_id),
        teamName: teamName(entry.team_id),
        shirtNumber: entry.shirt_number,
        playerName: player
          ? player.display_name || `${player.first_name} ${player.last_name}`
          : `Player ${entry.player_id}`,
        position: player?.position ?? null,
        active: player?.is_active === 1,
        playerSlug: player?.slug ?? "",
      };
    });
    return rawCsvResponse(rostersToCsv(rows), exportFilename("rosters"));
  }),
  "admin/export/players": exportRoute(async (ctx) => {
    const players = await listPlayers(mutation(ctx));
    return rawCsvResponse(
      playersToCsv(
        players.map((p) => ({
          firstName: p.first_name,
          lastName: p.last_name,
          displayName: p.display_name,
          slug: p.slug,
          position: p.position,
          active: p.is_active === 1,
          photoUrl: p.photo_url,
          photoConsent: p.photo_consent === 1,
          bio: p.bio,
        })),
      ),
      exportFilename("players"),
    );
  }),
  "admin/export/teams": exportRoute(async (ctx) => {
    const storage = storageFor(ctx);
    const [teams, venues] = await Promise.all([
      listTeams(mutation(ctx)),
      listVenues(mutation(ctx)),
    ]);
    const venueName = (id: number | null) =>
      id === null ? null : (venues.find((v) => v.id === id)?.name ?? null);
    return rawCsvResponse(
      teamsToCsv(
        teams.map((t) => ({
          name: t.name,
          slug: t.slug,
          shortName: t.short_name,
          homeVenueName: venueName(t.home_venue_id),
          notes: t.notes,
        })),
      ),
      exportFilename("teams"),
    );
  }),
  "admin/export/venues": exportRoute(async (ctx) => {
    const venues = await listVenues(mutation(ctx));
    return rawCsvResponse(
      venuesToCsv(
        venues.map((v) => ({
          name: v.name,
          slug: v.slug,
          addressLine1: v.address_line1,
          addressLine2: v.address_line2,
          city: v.city,
          region: v.region,
          postalCode: v.postal_code,
          country: v.country,
          notes: v.notes,
          latitude: v.latitude ?? null,
          longitude: v.longitude ?? null,
        })),
      ),
      exportFilename("venues"),
    );
  }),
};
