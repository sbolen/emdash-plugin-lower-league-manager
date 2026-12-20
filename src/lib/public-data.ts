import { versionedCrestUrl } from "./crests";
import { readVenueCoordinates } from "./geo";
import {
  collectAll,
  getAll,
  getById,
  type LeagueStorage,
  type StorageWhereClause,
} from "../storage/league-storage";
import type {
  CompetitionDocument,
  MatchDocument,
  MatchEventDocument,
  PlayerDocument,
  PlayerMatchStatDocument,
  SeasonDocument,
  SquadMemberDocument,
  TeamDocument,
  VenueDocument,
} from "../storage/schema";
import {
  calculatePlayerSeasonStats,
  calculateStandings,
  type FormResult,
  type MatchInput,
  type PlayerMatchStatsInput,
  type PlayerSeasonStats,
  type StandingsRow,
} from "./stats";
import {
  normalizeShirtNumber,
  parseTiebreakersJson,
  shirtNumberSortValue,
  type TiebreakerKey,
} from "./validation";

export interface PublicSeason {
  id: number;
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  is_current: number;
  points_win: number;
  points_draw: number;
  points_loss: number;
  tiebreakers: string;
}

export interface PublicCompetition {
  id: number;
  season_id: number;
  name: string;
  slug: string;
  kind: string;
  description: string | null;
  display_order: number;
}

export interface PublicTeam {
  id: number;
  name: string;
  slug: string;
  short_name: string | null;
  home_venue_name: string | null;
}

export interface PublicMatch extends MatchInput {
  competitionId: number;
  competitionName: string;
  competitionSlug: string;
  matchweek: number | null;
  venueName: string | null;
  homeTeamName: string;
  homeTeamSlug: string;
  awayTeamName: string;
  awayTeamSlug: string;
  live: {
    homeScore: number;
    awayScore: number;
    startedAt: string;
  } | null;
}

export interface PublicContext {
  seasons: PublicSeason[];
  season: PublicSeason | null;
  competitions: PublicCompetition[];
  competition: PublicCompetition | null;
}

export interface StandingsTeamRow extends StandingsRow {
  teamName: string;
  teamSlug: string;
  teamShortName: string | null;
}

export interface PlayerStatsViewRow extends PlayerSeasonStats {
  playerName: string;
  playerSlug: string;
  position: string | null;
  teamName: string;
  teamSlug: string;
}

export interface PublicPlayer {
  id: number;
  name: string;
  slug: string;
  position: string | null;
  photoUrl: string | null;
}

export interface RosterMember extends PublicPlayer {
  shirtNumber: string | null;
}

export interface TeamRoster {
  team: PublicTeam;
  members: RosterMember[];
}

export interface PublicPlayerProfile extends PublicPlayer {
  nationality: string | null;
  bio: string | null;
  rosters: Array<{
    seasonName: string;
    seasonSlug: string;
    teamName: string;
    teamSlug: string;
    shirtNumber: string | null;
    isCurrent: boolean;
  }>;
}

export interface PublicTeamProfile {
  team: {
    id: number;
    name: string;
    slug: string;
    shortName: string | null;
    venueName: string | null;
    venueCity: string | null;
    venueRegion: string | null;
    venueLatitude: number | null;
    venueLongitude: number | null;
    crestUrl: string | null;
  };
  competitions: Array<{ id: number; name: string; slug: string; kind: string }>;
  roster: RosterMember[];
  matches: PublicMatch[];
}

export interface SeasonFixtures {
  season: PublicSeason | null;
  teams: PublicTeam[];
  matches: PublicMatch[];
  team: PublicTeam | null;
  opponent: PublicTeam | null;
}

export interface PublicContextOptions {
  defaultSeasonSlug?: string | null;
  defaultCompetitionSlug?: string | null;
}

export function getFormResultLabel(result: FormResult): string {
  if (result === "W") {
    return "Win";
  }
  if (result === "D") {
    return "Draw";
  }
  return "Loss";
}

export function getMatchStatusLabel(
  match: Pick<PublicMatch, "status">,
): string {
  switch (match.status) {
    case "completed":
      return "Completed";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Canceled";
    default:
      return "Scheduled";
  }
}

export function formatMatchScore(
  match: Pick<PublicMatch, "status" | "homeScore" | "awayScore" | "live">,
): string {
  if (match.live) {
    return `Live ${match.live.homeScore}–${match.live.awayScore}`;
  }
  if (
    match.status === "completed" &&
    match.homeScore !== null &&
    match.awayScore !== null
  ) {
    return `${match.homeScore}–${match.awayScore}`;
  }
  return getMatchStatusLabel(match);
}

export function getDisplayName(player: {
  display_name?: string | null;
  first_name: string;
  last_name: string;
}): string {
  const preferred = player.display_name?.trim();
  return preferred || `${player.first_name} ${player.last_name}`.trim();
}

function toPublicSeason(season: SeasonDocument): PublicSeason {
  return {
    id: season.id,
    name: season.name,
    slug: season.slug,
    start_date: season.start_date,
    end_date: season.end_date,
    is_current: season.is_current,
    points_win: season.points_win,
    points_draw: season.points_draw,
    points_loss: season.points_loss,
    tiebreakers: season.tiebreakers,
  };
}

function toPublicCompetition(
  competition: CompetitionDocument,
): PublicCompetition {
  return {
    id: competition.id,
    season_id: competition.season_id,
    name: competition.name,
    slug: competition.slug,
    kind: competition.kind,
    description: competition.description,
    display_order: competition.display_order,
  };
}

export async function listPublicSeasons(
  storage: LeagueStorage,
): Promise<PublicSeason[]> {
  const seasons = await getAll(storage.seasons);
  return seasons
    .map(toPublicSeason)
    .sort(
      (left, right) =>
        right.is_current - left.is_current ||
        (right.start_date ?? "").localeCompare(left.start_date ?? "") ||
        right.name.localeCompare(left.name),
    );
}

export async function resolveSeasonBySlug(
  storage: LeagueStorage,
  slug: string | null,
  options: PublicContextOptions = {},
): Promise<PublicSeason | null> {
  const seasons = await listPublicSeasons(storage);
  return (
    (slug ? seasons.find((season) => season.slug === slug) : undefined) ??
    (options.defaultSeasonSlug
      ? seasons.find((season) => season.slug === options.defaultSeasonSlug)
      : undefined) ??
    seasons.find((season) => season.is_current === 1) ??
    seasons[0] ??
    null
  );
}

export async function listPublicCompetitions(
  storage: LeagueStorage,
  seasonId: number,
): Promise<PublicCompetition[]> {
  const page = await collectAll(storage.competitions, {
    where: { season_id: seasonId },
    orderBy: { display_order: "asc" },
  });
  return page
    .map((item) => toPublicCompetition(item.data))
    .sort(
      (left, right) =>
        left.display_order - right.display_order ||
        left.name.localeCompare(right.name),
    );
}

export async function resolvePublicContext(
  storage: LeagueStorage,
  url: URL,
  options: PublicContextOptions = {},
): Promise<PublicContext> {
  const seasons = await listPublicSeasons(storage);
  const requestedSeason = url.searchParams.get("season");
  const season =
    (requestedSeason
      ? seasons.find((entry) => entry.slug === requestedSeason)
      : undefined) ??
    (options.defaultSeasonSlug
      ? seasons.find((entry) => entry.slug === options.defaultSeasonSlug)
      : undefined) ??
    seasons.find((entry) => entry.is_current === 1) ??
    seasons[0] ??
    null;
  const competitions = season
    ? await listPublicCompetitions(storage, season.id)
    : [];
  const requestedCompetition = url.searchParams.get("competition");
  const competition =
    (requestedCompetition
      ? competitions.find((entry) => entry.slug === requestedCompetition)
      : undefined) ??
    (options.defaultCompetitionSlug
      ? competitions.find(
          (entry) => entry.slug === options.defaultCompetitionSlug,
        )
      : undefined) ??
    competitions.find((entry) => entry.kind === "league") ??
    competitions[0] ??
    null;
  return { seasons, season, competitions, competition };
}

export async function listPublicTeams(
  storage: LeagueStorage,
): Promise<PublicTeam[]> {
  const [teams, venues] = await Promise.all([
    getAll(storage.teams),
    getAll(storage.venues),
  ]);
  const venueById = new Map(venues.map((venue) => [venue.id, venue]));
  return teams
    .map((team) => ({
      id: team.id,
      name: team.name,
      slug: team.slug,
      short_name: team.short_name,
      home_venue_name:
        team.home_venue_id !== null
          ? (venueById.get(team.home_venue_id)?.name ?? null)
          : null,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

export async function listCompetitionTeams(
  storage: LeagueStorage,
  competitionId: number,
): Promise<PublicTeam[]> {
  const [allTeams, venues, memberships] = await Promise.all([
    getAll(storage.teams),
    getAll(storage.venues),
    collectAll(storage.competition_memberships, {
      where: { competition_id: competitionId },
    }),
  ]);
  const teamIds = new Set(memberships.map((item) => item.data.team_id));
  const venueById = new Map(venues.map((venue) => [venue.id, venue]));
  return allTeams
    .filter((team) => teamIds.has(team.id))
    .map((team) => ({
      id: team.id,
      name: team.name,
      slug: team.slug,
      short_name: team.short_name,
      home_venue_name:
        team.home_venue_id !== null
          ? (venueById.get(team.home_venue_id)?.name ?? null)
          : null,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

async function loadMatchLookups(storage: LeagueStorage) {
  const [competitions, teams, venues, liveMatches] = await Promise.all([
    getAll(storage.competitions),
    getAll(storage.teams),
    getAll(storage.venues),
    getAll(storage.live_matches),
  ]);
  return {
    competitionById: new Map(
      competitions.map((competition) => [competition.id, competition]),
    ),
    teamById: new Map(teams.map((team) => [team.id, team])),
    venueById: new Map(venues.map((venue) => [venue.id, venue])),
    liveByMatchId: new Map(liveMatches.map((live) => [live.match_id, live])),
  };
}

type MatchLookups = Awaited<ReturnType<typeof loadMatchLookups>>;

function toPublicMatch(
  match: MatchDocument,
  lookups: MatchLookups,
): PublicMatch {
  const competition = lookups.competitionById.get(match.competition_id);
  const homeTeam = lookups.teamById.get(match.home_team_id);
  const awayTeam = lookups.teamById.get(match.away_team_id);
  const venue =
    match.venue_id !== null ? lookups.venueById.get(match.venue_id) : undefined;
  const live = lookups.liveByMatchId.get(match.id);
  return {
    id: match.id,
    competitionId: match.competition_id,
    competitionName: competition?.name ?? `Competition ${match.competition_id}`,
    competitionSlug: competition?.slug ?? "",
    matchweek: match.matchweek,
    homeTeamId: match.home_team_id,
    awayTeamId: match.away_team_id,
    homeScore: match.home_score,
    awayScore: match.away_score,
    status: match.status,
    kickoffAt: match.kickoff_at,
    venueName: venue?.name ?? null,
    homeTeamName: homeTeam?.name ?? `Team ${match.home_team_id}`,
    homeTeamSlug: homeTeam?.slug ?? "",
    awayTeamName: awayTeam?.name ?? `Team ${match.away_team_id}`,
    awayTeamSlug: awayTeam?.slug ?? "",
    live: live
      ? {
          homeScore: live.home_score,
          awayScore: live.away_score,
          startedAt: live.started_at,
        }
      : null,
  };
}

function sortMatches(matches: PublicMatch[]): PublicMatch[] {
  return matches.sort(
    (left, right) =>
      left.kickoffAt.localeCompare(right.kickoffAt) || left.id - right.id,
  );
}

async function queryMatches(
  storage: LeagueStorage,
  where: StorageWhereClause,
): Promise<PublicMatch[]> {
  const [matchItems, lookups] = await Promise.all([
    collectAll(storage.matches, { where, orderBy: { kickoff_at: "asc" } }),
    loadMatchLookups(storage),
  ]);
  return sortMatches(
    matchItems.map((item) => toPublicMatch(item.data, lookups)),
  );
}

export async function listCompetitionMatches(
  storage: LeagueStorage,
  competitionId: number,
): Promise<PublicMatch[]> {
  return queryMatches(storage, { competition_id: competitionId });
}

export async function listSeasonMatches(
  storage: LeagueStorage,
  seasonId: number,
): Promise<PublicMatch[]> {
  return queryMatches(storage, { season_id: seasonId });
}

function toPlayerMatchStatsInput(
  row: PlayerMatchStatDocument,
): PlayerMatchStatsInput {
  return {
    matchId: row.match_id,
    playerId: row.player_id,
    teamId: row.team_id,
    started: row.started,
    minutesPlayed: row.minutes_played,
    goals: row.goals,
    assists: row.assists,
    yellowCards: row.yellow_cards,
    redCards: row.red_cards,
    cleanSheet: row.clean_sheet,
    goalsConceded: row.goals_conceded,
  };
}

export async function listPlayerMatchStatsForMatches(
  storage: LeagueStorage,
  matchIds: number[],
): Promise<PlayerMatchStatsInput[]> {
  if (matchIds.length === 0) {
    return [];
  }
  const rows: PlayerMatchStatDocument[] = [];
  const chunkSize = 100;
  for (let index = 0; index < matchIds.length; index += chunkSize) {
    const chunk = matchIds.slice(index, index + chunkSize);
    const items = await collectAll(storage.player_match_stats, {
      where: { match_id: { in: chunk } },
    });
    rows.push(...items.map((item) => item.data));
  }
  return rows.map(toPlayerMatchStatsInput);
}

export async function listPlayerMatchStatsForCompetition(
  storage: LeagueStorage,
  competitionId: number,
): Promise<PlayerMatchStatsInput[]> {
  const matchItems = await collectAll(storage.matches, {
    where: { competition_id: competitionId },
  });
  return listPlayerMatchStatsForMatches(
    storage,
    matchItems.map((item) => item.data.id),
  );
}

export async function getStandingsForCompetition(
  storage: LeagueStorage,
  season: PublicSeason,
  competition: PublicCompetition,
): Promise<StandingsTeamRow[]> {
  const [teams, matches, playerMatchStats] = await Promise.all([
    listCompetitionTeams(storage, competition.id),
    listCompetitionMatches(storage, competition.id),
    listPlayerMatchStatsForCompetition(storage, competition.id),
  ]);
  const standings = calculateStandings({
    teams: teams.map((team) => ({ id: team.id, name: team.name })),
    matches,
    scoring: {
      pointsWin: season.points_win,
      pointsDraw: season.points_draw,
      pointsLoss: season.points_loss,
    },
    tiebreakers: parseTiebreakersJson(season.tiebreakers) as TiebreakerKey[],
    playerMatchStats,
  });
  const teamById = new Map(teams.map((team) => [team.id, team]));
  return standings.map((row) => {
    const team = teamById.get(row.teamId);
    return {
      ...row,
      teamName: team?.name ?? `Team ${row.teamId}`,
      teamSlug: team?.slug ?? "",
      teamShortName: team?.short_name ?? null,
    };
  });
}

export async function getPlayerStatsForCompetition(
  storage: LeagueStorage,
  _season: PublicSeason,
  competition: PublicCompetition,
): Promise<PlayerStatsViewRow[]> {
  const [matches, stats] = await Promise.all([
    listCompetitionMatches(storage, competition.id),
    listPlayerMatchStatsForCompetition(storage, competition.id),
  ]);
  const aggregates = calculatePlayerSeasonStats({ matches, stats });

  const [players, teams] = await Promise.all([
    getAll(storage.players),
    getAll(storage.teams),
  ]);
  const playerById = new Map(players.map((player) => [player.id, player]));
  const teamById = new Map(teams.map((team) => [team.id, team]));

  const rows = aggregates.map((row) => {
    const player = playerById.get(row.playerId);
    const team = teamById.get(row.teamId);
    return {
      ...row,
      playerName: player ? getDisplayName(player) : `Player ${row.playerId}`,
      playerSlug: player?.slug ?? "",
      position: player?.position ?? null,
      teamName: team ? team.name : `Team ${row.teamId}`,
      teamSlug: team?.slug ?? "",
    };
  });

  rows.sort(
    (left, right) =>
      right.goals - left.goals ||
      right.assists - left.assists ||
      right.appearances - left.appearances ||
      left.playerName.localeCompare(right.playerName) ||
      left.teamName.localeCompare(right.teamName),
  );
  return rows;
}

function toPublicPlayer(player: PlayerDocument): PublicPlayer {
  return {
    id: player.id,
    name: getDisplayName(player),
    slug: player.slug,
    position: player.position,
    photoUrl: player.photo_consent === 1 ? player.photo_url : null,
  };
}

export async function listAllActivePlayers(
  storage: LeagueStorage,
): Promise<PublicPlayer[]> {
  const players = await getAll(storage.players, {
    where: { is_active: 1 },
    orderBy: { last_name: "asc" },
  });
  return players
    .filter((player) => player.is_active === 1)
    .map(toPublicPlayer)
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) || left.id - right.id,
    );
}

export async function listSquadRostersForSeason(
  storage: LeagueStorage,
  seasonId: number | null,
): Promise<TeamRoster[]> {
  if (seasonId === null) {
    return [];
  }
  const [allTeams, venues, competitions, memberships, squadMembers, players] =
    await Promise.all([
      getAll(storage.teams),
      getAll(storage.venues),
      collectAll(storage.competitions, { where: { season_id: seasonId } }),
      getAll(storage.competition_memberships),
      collectAll(storage.squad_members, { where: { season_id: seasonId } }),
      getAll(storage.players),
    ]);
  const competitionIds = new Set(competitions.map((item) => item.data.id));
  const teamIds = new Set<number>();
  for (const membership of memberships) {
    if (competitionIds.has(membership.competition_id)) {
      teamIds.add(membership.team_id);
    }
  }
  for (const member of squadMembers) {
    teamIds.add(member.data.team_id);
  }
  const venueById = new Map(venues.map((venue) => [venue.id, venue]));
  const playerById = new Map(players.map((player) => [player.id, player]));
  const teams: PublicTeam[] = allTeams
    .filter((team) => teamIds.has(team.id))
    .map((team) => ({
      id: team.id,
      name: team.name,
      slug: team.slug,
      short_name: team.short_name,
      home_venue_name:
        team.home_venue_id !== null
          ? (venueById.get(team.home_venue_id)?.name ?? null)
          : null,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

  const byTeam = new Map<number, RosterMember[]>();
  for (const item of squadMembers) {
    const member = item.data;
    const player = playerById.get(member.player_id);
    if (!player || player.is_active !== 1) {
      continue;
    }
    const list = byTeam.get(member.team_id) ?? [];
    list.push({
      id: player.id,
      name: getDisplayName(player),
      slug: player.slug,
      position: player.position,
      photoUrl: player.photo_consent === 1 ? player.photo_url : null,
      shirtNumber: normalizeShirtNumber(member.shirt_number),
    });
    byTeam.set(member.team_id, list);
  }
  for (const list of byTeam.values()) {
    list.sort(
      (left, right) =>
        shirtNumberSortValue(left.shirtNumber) -
          shirtNumberSortValue(right.shirtNumber) ||
        left.name.localeCompare(right.name),
    );
  }
  return teams.map((team) => ({ team, members: byTeam.get(team.id) ?? [] }));
}

export async function getPublicPlayerBySlug(
  storage: LeagueStorage,
  slug: string,
): Promise<PublicPlayerProfile | null> {
  const playerItem = (
    await storage.players.query({ where: { slug }, limit: 1 })
  ).items[0];
  if (!playerItem || playerItem.data.is_active !== 1) {
    return null;
  }
  const player = playerItem.data;
  const [squadItems, seasons, teams] = await Promise.all([
    collectAll(storage.squad_members, { where: { player_id: player.id } }),
    getAll(storage.seasons),
    getAll(storage.teams),
  ]);
  const seasonById = new Map(seasons.map((season) => [season.id, season]));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const rosters = squadItems
    .map((item) => {
      const season = seasonById.get(item.data.season_id);
      const team = teamById.get(item.data.team_id);
      if (!season || !team) {
        return null;
      }
      return {
        seasonName: season.name,
        seasonSlug: season.slug,
        isCurrent: season.is_current === 1,
        teamName: team.name,
        teamSlug: team.slug,
        shirtNumber: normalizeShirtNumber(item.data.shirt_number),
        startDate: season.start_date ?? "",
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort(
      (left, right) =>
        Number(right.isCurrent) - Number(left.isCurrent) ||
        right.startDate.localeCompare(left.startDate) ||
        right.seasonName.localeCompare(left.seasonName) ||
        left.teamName.localeCompare(right.teamName),
    )
    .map(({ startDate: _startDate, ...row }) => row);
  return {
    ...toPublicPlayer(player),
    nationality: player.nationality ?? null,
    bio: player.bio,
    rosters,
  };
}

export async function getPublicTeamBySlug(
  storage: LeagueStorage,
  slug: string,
  seasonId: number | null,
): Promise<PublicTeamProfile | null> {
  const teamItem = (await storage.teams.query({ where: { slug }, limit: 1 }))
    .items[0];
  if (!teamItem) {
    return null;
  }
  const team = teamItem.data;
  const [venues, competitionsInSeason, memberships, players] =
    await Promise.all([
      getAll(storage.venues),
      seasonId !== null
        ? collectAll(storage.competitions, {
            where: { season_id: seasonId },
            orderBy: { display_order: "asc" },
          })
        : Promise.resolve([]),
      getAll(storage.competition_memberships),
      getAll(storage.players),
    ]);
  const venue =
    team.home_venue_id !== null
      ? venues.find((entry) => entry.id === team.home_venue_id)
      : undefined;
  const competitionIds = new Set(
    competitionsInSeason.map((item) => item.data.id),
  );
  const teamCompetitionIds = new Set(
    memberships
      .filter(
        (membership) =>
          membership.team_id === team.id &&
          competitionIds.has(membership.competition_id),
      )
      .map((membership) => membership.competition_id),
  );
  const competitions = competitionsInSeason
    .map((item) => item.data)
    .filter((competition) => teamCompetitionIds.has(competition.id))
    .sort(
      (left, right) =>
        left.display_order - right.display_order ||
        left.name.localeCompare(right.name),
    );

  let roster: RosterMember[] = [];
  let matches: PublicMatch[] = [];
  if (seasonId !== null) {
    const [squadItems, seasonMatches] = await Promise.all([
      collectAll(storage.squad_members, {
        where: { season_id: seasonId, team_id: team.id },
      }),
      listSeasonMatches(storage, seasonId),
    ]);
    const playerById = new Map(players.map((player) => [player.id, player]));
    roster = squadItems
      .flatMap((item) => {
        const player = playerById.get(item.data.player_id);
        if (!player || player.is_active !== 1) {
          return [];
        }
        const member: RosterMember = {
          id: player.id,
          name: getDisplayName(player),
          slug: player.slug,
          position: player.position,
          photoUrl: player.photo_consent === 1 ? player.photo_url : null,
          shirtNumber: normalizeShirtNumber(item.data.shirt_number),
        };
        return [member];
      })
      .sort(
        (left, right) =>
          shirtNumberSortValue(left.shirtNumber) -
            shirtNumberSortValue(right.shirtNumber) ||
          left.name.localeCompare(right.name),
      );
    matches = seasonMatches.filter(
      (match) => match.homeTeamId === team.id || match.awayTeamId === team.id,
    );
  }

  const venueCoordinates = venue
    ? readVenueCoordinates(venue.latitude, venue.longitude)
    : null;
  return {
    team: {
      id: team.id,
      name: team.name,
      slug: team.slug,
      shortName: team.short_name,
      venueName: venue?.name ?? null,
      venueCity: venue?.city ?? null,
      venueRegion: venue?.region ?? null,
      venueLatitude: venueCoordinates?.latitude ?? null,
      venueLongitude: venueCoordinates?.longitude ?? null,
      crestUrl: versionedCrestUrl(team.crest_url, team.crest_updated_at),
    },
    competitions: competitions.map((competition) => ({
      id: competition.id,
      name: competition.name,
      slug: competition.slug,
      kind: competition.kind,
    })),
    roster,
    matches,
  };
}

export async function listTeamsWithSeasonCompetitions(
  storage: LeagueStorage,
  seasonId: number | null,
): Promise<
  Array<PublicTeam & { competitions: string[]; crestUrl: string | null }>
> {
  const [teams, venues, memberships, competitions] = await Promise.all([
    getAll(storage.teams),
    getAll(storage.venues),
    getAll(storage.competition_memberships),
    seasonId !== null
      ? collectAll(storage.competitions, {
          where: { season_id: seasonId },
          orderBy: { display_order: "asc" },
        })
      : Promise.resolve([]),
  ]);
  const venueById = new Map(venues.map((venue) => [venue.id, venue]));
  const competitionById = new Map(
    competitions.map((item) => [item.data.id, item.data]),
  );
  const orderedCompetitions = competitions
    .map((item) => item.data)
    .sort(
      (left, right) =>
        left.display_order - right.display_order ||
        left.name.localeCompare(right.name),
    );
  const byTeam = new Map<number, string[]>();
  for (const membership of memberships) {
    if (!competitionById.has(membership.competition_id)) {
      continue;
    }
    const list = byTeam.get(membership.team_id) ?? [];
    const name = competitionById.get(membership.competition_id)?.name;
    if (name && !list.includes(name)) {
      list.push(name);
    }
    byTeam.set(membership.team_id, list);
  }
  void orderedCompetitions;
  return teams
    .map((team) => ({
      id: team.id,
      name: team.name,
      slug: team.slug,
      short_name: team.short_name,
      home_venue_name:
        team.home_venue_id !== null
          ? (venueById.get(team.home_venue_id)?.name ?? null)
          : null,
      competitions: byTeam.get(team.id) ?? [],
      crestUrl: versionedCrestUrl(team.crest_url, team.crest_updated_at),
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

export async function getSeasonFixtures(
  storage: LeagueStorage,
  season: PublicSeason | null,
  teamSlug: string | null,
  opponentSlug: string | null,
): Promise<SeasonFixtures> {
  const teams = await listPublicTeams(storage);
  const team = teamSlug
    ? (teams.find((entry) => entry.slug === teamSlug) ?? null)
    : null;
  const opponent = opponentSlug
    ? (teams.find((entry) => entry.slug === opponentSlug) ?? null)
    : null;

  let matches = season ? await listSeasonMatches(storage, season.id) : [];
  if (team && opponent) {
    matches = matches.filter(
      (match) =>
        (match.homeTeamId === team.id && match.awayTeamId === opponent.id) ||
        (match.homeTeamId === opponent.id && match.awayTeamId === team.id),
    );
  } else if (team) {
    matches = matches.filter(
      (match) => match.homeTeamId === team.id || match.awayTeamId === team.id,
    );
  } else if (opponent) {
    matches = matches.filter(
      (match) =>
        match.homeTeamId === opponent.id || match.awayTeamId === opponent.id,
    );
  }

  return { season, teams, matches, team, opponent };
}

export interface LiveEventView {
  id: number;
  minute: number;
  stoppageMinute: number;
  teamId: number;
  teamName: string;
  teamSlug: string;
  eventType: MatchEventDocument["event_type"];
  reason: string | null;
  playerName: string | null;
  playerSlug: string | null;
  assistName: string | null;
  assistSlug: string | null;
}

export type LiveMatchStatus =
  "scheduled" | "live" | "completed" | "postponed" | "cancelled";

export interface LiveMatchSnapshot {
  id: number;
  competitionId: number;
  competitionName: string;
  competitionSlug: string;
  seasonName: string;
  seasonSlug: string;
  matchweek: number | null;
  kickoffAt: string;
  venueName: string | null;
  homeTeamId: number;
  homeTeamName: string;
  homeTeamSlug: string;
  homeCrestUrl: string | null;
  awayTeamId: number;
  awayTeamName: string;
  awayTeamSlug: string;
  awayCrestUrl: string | null;
  status: LiveMatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  startedAt: string | null;
  updatedAt: string;
  events: LiveEventView[];
}

export interface LiveMatchSummary {
  id: number;
  competitionName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number;
  awayScore: number;
  startedAt: string;
  updatedAt: string;
}

export interface LiveSquadPlayer {
  id: number;
  name: string;
  position: string | null;
  shirtNumber: string | null;
}

export function formatEventMinute(minute: number, stoppageMinute = 0): string {
  return `${minute}${stoppageMinute > 0 ? `+${stoppageMinute}` : ""}'`;
}

export function getLiveEventLabel(
  event: Pick<LiveEventView, "eventType">,
): string {
  switch (event.eventType) {
    case "goal":
      return "Goal";
    case "penalty_scored":
      return "Penalty scored";
    case "penalty_saved":
      return "Penalty saved";
    case "yellow_card":
      return "Yellow card";
    case "red_card":
      return "Red card";
  }
}

export async function getMatchLiveSnapshot(
  storage: LeagueStorage,
  matchId: number,
): Promise<LiveMatchSnapshot | null> {
  const match = await getById(storage.matches, matchId);
  if (!match) {
    return null;
  }
  const [competition, season, homeTeam, awayTeam, venue, live, eventItems] =
    await Promise.all([
      getById(storage.competitions, match.competition_id),
      getById(storage.seasons, match.season_id),
      getById(storage.teams, match.home_team_id),
      getById(storage.teams, match.away_team_id),
      match.venue_id !== null
        ? getById(storage.venues, match.venue_id)
        : Promise.resolve(null),
      getById(storage.live_matches, match.id),
      collectAll(storage.match_events, {
        where: { match_id: match.id },
        orderBy: { minute: "asc" },
      }),
    ]);
  const events = eventItems
    .map((item) => item.data)
    .sort(
      (left, right) =>
        left.minute - right.minute ||
        left.stoppage_minute - right.stoppage_minute ||
        left.id - right.id,
    );
  const teamIds = new Set<number>([match.home_team_id, match.away_team_id]);
  const playerIds = new Set<number>();
  for (const event of events) {
    if (event.player_id !== null) playerIds.add(event.player_id);
    if (event.related_player_id !== null)
      playerIds.add(event.related_player_id);
  }
  const [teams, players] = await Promise.all([
    Promise.all([...teamIds].map((id) => getById(storage.teams, id))),
    Promise.all([...playerIds].map((id) => getById(storage.players, id))),
  ]);
  const teamById = new Map(
    teams
      .filter((team): team is TeamDocument => team !== null)
      .map((team) => [team.id, team]),
  );
  const playerById = new Map(
    players
      .filter((player): player is PlayerDocument => player !== null)
      .map((player) => [player.id, player]),
  );
  const liveView: LiveEventView[] = events.map((event) => {
    const team = teamById.get(event.team_id);
    const player =
      event.player_id !== null ? playerById.get(event.player_id) : undefined;
    const assist =
      event.related_player_id !== null
        ? playerById.get(event.related_player_id)
        : undefined;
    return {
      id: event.id,
      minute: event.minute,
      stoppageMinute: event.stoppage_minute ?? 0,
      teamId: event.team_id,
      teamName: team?.name ?? `Team ${event.team_id}`,
      teamSlug: team?.slug ?? "",
      eventType: event.event_type,
      reason: event.reason ?? null,
      playerName: player ? getDisplayName(player) : null,
      playerSlug: player?.slug ?? null,
      assistName: assist ? getDisplayName(assist) : null,
      assistSlug: assist?.slug ?? null,
    };
  });
  const isLive = live !== null;
  return {
    id: match.id,
    competitionId: match.competition_id,
    competitionName: competition?.name ?? `Competition ${match.competition_id}`,
    competitionSlug: competition?.slug ?? "",
    seasonName: season?.name ?? `Season ${match.season_id}`,
    seasonSlug: season?.slug ?? "",
    matchweek: match.matchweek,
    kickoffAt: match.kickoff_at,
    venueName: venue?.name ?? null,
    homeTeamId: match.home_team_id,
    homeTeamName: homeTeam?.name ?? `Team ${match.home_team_id}`,
    homeTeamSlug: homeTeam?.slug ?? "",
    homeCrestUrl: homeTeam
      ? versionedCrestUrl(homeTeam.crest_url, homeTeam.crest_updated_at)
      : null,
    awayTeamId: match.away_team_id,
    awayTeamName: awayTeam?.name ?? `Team ${match.away_team_id}`,
    awayTeamSlug: awayTeam?.slug ?? "",
    awayCrestUrl: awayTeam
      ? versionedCrestUrl(awayTeam.crest_url, awayTeam.crest_updated_at)
      : null,
    status: isLive ? "live" : match.status,
    homeScore: isLive ? live.home_score : match.home_score,
    awayScore: isLive ? live.away_score : match.away_score,
    startedAt: isLive ? live.started_at : null,
    updatedAt: live?.updated_at ?? match.updated_at,
    events: liveView,
  };
}

export async function listLiveMatchSummaries(
  storage: LeagueStorage,
): Promise<LiveMatchSummary[]> {
  const liveItems = await collectAll(storage.live_matches, {
    orderBy: { started_at: "asc" },
  });
  const summaries: LiveMatchSummary[] = [];
  for (const item of liveItems) {
    const live = item.data;
    const match = await getById(storage.matches, live.match_id);
    if (!match) continue;
    const [competition, homeTeam, awayTeam] = await Promise.all([
      getById(storage.competitions, match.competition_id),
      getById(storage.teams, match.home_team_id),
      getById(storage.teams, match.away_team_id),
    ]);
    summaries.push({
      id: match.id,
      competitionName:
        competition?.name ?? `Competition ${match.competition_id}`,
      homeTeamName: homeTeam?.name ?? `Team ${match.home_team_id}`,
      awayTeamName: awayTeam?.name ?? `Team ${match.away_team_id}`,
      homeScore: live.home_score,
      awayScore: live.away_score,
      startedAt: live.started_at,
      updatedAt: live.updated_at,
    });
  }
  return summaries.sort(
    (left, right) =>
      left.startedAt.localeCompare(right.startedAt) || left.id - right.id,
  );
}

export async function listLiveSquadPlayers(
  storage: LeagueStorage,
  seasonId: number,
  teamId: number,
): Promise<LiveSquadPlayer[]> {
  const [squadItems, players] = await Promise.all([
    collectAll(storage.squad_members, {
      where: { season_id: seasonId, team_id: teamId },
    }),
    getAll(storage.players),
  ]);
  const playerById = new Map(players.map((player) => [player.id, player]));
  return squadItems
    .flatMap((item) => {
      const player = playerById.get(item.data.player_id);
      if (!player) return [];
      const row: LiveSquadPlayer = {
        id: player.id,
        name: getDisplayName(player),
        position: player.position,
        shirtNumber: normalizeShirtNumber(item.data.shirt_number),
      };
      return [row];
    })
    .sort(
      (left, right) =>
        shirtNumberSortValue(left.shirtNumber) -
          shirtNumberSortValue(right.shirtNumber) ||
        left.name.localeCompare(right.name),
    );
}
