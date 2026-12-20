import { beforeEach, describe, expect, it } from "vitest";
import { seedSampleLeague } from "../src/seed";
import { collectAll } from "../src/storage/league-storage";
import {
  formatMatchScore,
  getMatchLiveSnapshot,
  getPlayerStatsForCompetition,
  getPublicPlayerBySlug,
  getPublicTeamBySlug,
  getSeasonFixtures,
  getStandingsForCompetition,
  listAllActivePlayers,
  listLiveMatchSummaries,
  listSquadRostersForSeason,
  listTeamsWithSeasonCompetitions,
  resolvePublicContext,
  resolveSeasonBySlug,
} from "../src/lib/public-data";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import type { LeagueStorage } from "../src/storage/league-storage";

describe("public data loaders", () => {
  let storage: LeagueStorage;

  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
  });

  it("resolves the current season and first league competition by default", async () => {
    const context = await resolvePublicContext(
      storage,
      new URL("https://example.test/table"),
    );
    expect(context.season?.slug).toBe("2026-fall");
    expect(context.competition?.slug).toBe("4th-division");
  });

  it("honors default season and competition settings", async () => {
    const season = await resolveSeasonBySlug(storage, null, {
      defaultSeasonSlug: "2026-fall",
    });
    expect(season?.name).toBe("2026 Fall");
  });

  it("calculates standings from completed matches only", async () => {
    const context = await resolvePublicContext(
      storage,
      new URL("https://example.test/table"),
    );
    const standings = await getStandingsForCompetition(
      storage,
      context.season!,
      context.competition!,
    );
    expect(standings.map((row) => row.teamName)).toEqual([
      "Riverside Athletic",
      "Northside FC",
      "Harbor City",
    ]);
    expect(standings[0]).toMatchObject({
      position: 1,
      teamName: "Riverside Athletic",
      played: 1,
      won: 1,
      goalsFor: 2,
      goalsAgainst: 1,
      goalDifference: 1,
      points: 3,
    });
    expect(standings[1]).toMatchObject({
      position: 2,
      teamName: "Northside FC",
      played: 1,
      drawn: 1,
      points: 1,
    });
    expect(standings[2]).toMatchObject({
      position: 3,
      played: 2,
      drawn: 1,
      lost: 1,
      points: 1,
    });
  });

  it("aggregates player season statistics", async () => {
    const context = await resolvePublicContext(
      storage,
      new URL("https://example.test/player-stats"),
    );
    const rows = await getPlayerStatsForCompetition(
      storage,
      context.season!,
      context.competition!,
    );
    const sam = rows.find((row) => row.playerSlug === "sam-rivera");
    expect(sam).toMatchObject({
      goals: 1,
      assists: 1,
      appearances: 1,
      starts: 1,
      minutesPlayed: 90,
    });
    const diego = rows.find((row) => row.playerSlug === "diego-santos");
    expect(diego).toMatchObject({ cleanSheets: 1, goalsConceded: 2 });
    // Live match stats are not included until the match is finished.
    expect(
      rows.find((row) => row.playerSlug === "noah-williams")?.appearances,
    ).toBe(1);
  });

  it("filters fixtures by team and opponent", async () => {
    const context = await resolvePublicContext(
      storage,
      new URL("https://example.test/fixtures?team=riverside-athletic"),
    );
    const fixtures = await getSeasonFixtures(
      storage,
      context.season,
      "riverside-athletic",
      null,
    );
    expect(fixtures.matches.map((match) => match.id)).toEqual([1, 3, 4]);
    const liveMatch = fixtures.matches.find((match) => match.id === 4);
    expect(formatMatchScore(liveMatch!)).toBe("Live 1–0");

    const matchup = await getSeasonFixtures(
      storage,
      context.season,
      "riverside-athletic",
      "harbor-city",
    );
    expect(matchup.matches.map((match) => match.id)).toEqual([1, 4]);
  });

  it("enforces player privacy rules for inactive players and photo consent", async () => {
    const active = await listAllActivePlayers(storage);
    expect(active.map((player) => player.slug)).not.toContain("ethan-brooks");

    const withConsent = await getPublicPlayerBySlug(storage, "sam-rivera");
    expect(withConsent?.photoUrl).toBe("/photos/sam-rivera.png");
    expect(withConsent?.nationality).toBe("US");
    const withoutConsent = await getPublicPlayerBySlug(storage, "owen-patel");
    expect(withoutConsent?.photoUrl).toBeNull();
    expect(withoutConsent?.nationality).toBe("GB-ENG");
    expect(await getPublicPlayerBySlug(storage, "ethan-brooks")).toBeNull();
  });

  it("lists rosters and active players", async () => {
    const rosters = await listSquadRostersForSeason(storage, 1);
    expect(rosters.map((entry) => entry.team.name)).toEqual([
      "Harbor City",
      "Northside FC",
      "Riverside Athletic",
    ]);
    const northside = rosters.find((entry) => entry.team.id === 3);
    expect(northside?.members.map((member) => member.slug)).toEqual([
      "noah-williams",
    ]);
  });

  it("builds team profiles with versioned crest URLs and season competitions", async () => {
    const harbor = await getPublicTeamBySlug(storage, "harbor-city", 1);
    expect(harbor?.team.crestUrl).toBe(
      "/_emdash/api/media/file/harbor-city.png?v=2026-09-01T12%3A00%3A00.000Z",
    );
    expect(harbor?.team).toMatchObject({
      venueName: "Harbor Field",
      venueLatitude: 39.8017,
      venueLongitude: -89.643,
    });
    expect(harbor?.competitions.map((competition) => competition.slug)).toEqual(
      ["4th-division"],
    );
    expect(harbor?.roster.length).toBe(4);

    // Legacy venue documents without coordinates produce null map fields.
    const venue = await storage.venues.get("2");
    await storage.venues.put("2", {
      ...venue!,
      latitude: undefined,
      longitude: undefined,
    });
    const legacyHarbor = await getPublicTeamBySlug(storage, "harbor-city", 1);
    expect(legacyHarbor?.team.venueLatitude).toBeNull();
    expect(legacyHarbor?.team.venueLongitude).toBeNull();
    await storage.venues.put("2", venue!);

    const teams = await listTeamsWithSeasonCompetitions(storage, 1);
    expect(
      teams.find((team) => team.slug === "harbor-city")?.competitions,
    ).toEqual(["4th Division"]);
  });

  it("builds live match snapshots and summaries", async () => {
    const snapshot = await getMatchLiveSnapshot(storage, 4);
    expect(snapshot).toMatchObject({
      status: "live",
      homeScore: 1,
      awayScore: 0,
      homeTeamName: "Riverside Athletic",
      awayTeamName: "Harbor City",
    });
    expect(snapshot?.events).toHaveLength(1);
    expect(snapshot?.events[0]).toMatchObject({
      eventType: "goal",
      playerName: "Sam Rivera",
      assistName: "Jordan Lee",
    });

    const summaries = await listLiveMatchSummaries(storage);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      id: 4,
      homeScore: 1,
      awayScore: 0,
    });
  });

  it("drains every page from storage queries", async () => {
    const base = (await storage.matches.get("1"))!;
    const extra = Array.from({ length: 125 }, (_, index) => ({
      id: `extra-${index}`,
      data: { ...base, id: 1000 + index, season_id: 99 },
    }));
    await storage.matches.putMany(extra);
    const page = await collectAll(storage.matches, {
      where: { season_id: 99 },
    });
    expect(page).toHaveLength(125);
  });
});
