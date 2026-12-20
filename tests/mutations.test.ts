import { beforeEach, describe, expect, it } from "vitest";
import {
  createCompetition,
  createMatch,
  createSeason,
  createTeam,
  createVenue,
  deleteCompetition,
  deleteMatch,
  deleteSeason,
  deleteTeam,
  deleteVenue,
  updateCompetition,
  updateMatch,
  updateSeason,
  updateTeam,
  updateVenue,
  listMatches,
  listSeasons,
  listTeams,
  listCompetitions,
} from "../src/mutations";
import { MutationError } from "../src/mutations/errors";
import { seedSampleLeague } from "../src/seed";
import { getAll } from "../src/storage/league-storage";
import {
  getStandingsForCompetition,
  resolvePublicContext,
} from "../src/lib/public-data";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import { createFakeKV, createMutationContext } from "./helpers/fake-kv";
import type { LeagueStorage } from "../src/storage/league-storage";
import type { MutationContext } from "../src/mutations/context";

function seasonInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "2027 Spring",
    slug: "2027-spring",
    start_date: "2027-02-01",
    end_date: "2027-05-31",
    is_current: false,
    points_win: "3",
    points_draw: "1",
    points_loss: "0",
    tiebreakers: ["goal_difference", "goals_scored"],
    ...overrides,
  };
}

function competitionInput(overrides: Record<string, unknown> = {}) {
  return {
    season_id: "2",
    name: "Premier Division",
    slug: "premier-division",
    kind: "league",
    description: "Top division",
    display_order: "1",
    team_ids: [1, 2],
    ...overrides,
  };
}

function teamInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "Eastside Rovers",
    slug: "eastside-rovers",
    short_name: "EAS",
    home_venue_id: "",
    notes: "",
    crest_url: "/_emdash/api/media/file/eastside.png",
    crest_media_id: "media-1",
    ...overrides,
  };
}

function matchInput(overrides: Record<string, unknown> = {}) {
  return {
    competition_id: "1",
    matchweek: "5",
    home_team_id: "1",
    away_team_id: "3",
    venue_id: "1",
    kickoff_at: "2026-10-03T18:00",
    status: "scheduled",
    home_score: "",
    away_score: "",
    notes: "",
    ...overrides,
  };
}

async function expectMutationError(
  promise: Promise<unknown>,
  code: MutationError["code"],
  messagePattern?: RegExp,
) {
  await expect(promise).rejects.toSatisfy(
    (error: unknown) =>
      error instanceof MutationError &&
      error.code === code &&
      (!messagePattern || messagePattern.test(error.message)),
  );
}

describe("mutation layer", () => {
  let storage: LeagueStorage;
  let ctx: MutationContext;
  let clock: { value: string };

  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
    clock = { value: "2026-12-17T10:00:00.000Z" };
    ctx = createMutationContext(storage, createFakeKV(), clock);
  });

  describe("seasons", () => {
    it("creates numbered seasons and keeps a single current season", async () => {
      const created = await createSeason(
        ctx,
        seasonInput({ is_current: true }),
      );
      expect(created.id).toBe(2);
      expect(created.is_current).toBe(1);
      const seasons = await listSeasons(ctx);
      expect(seasons.find((season) => season.id === 1)?.is_current).toBe(0);
      expect(seasons.find((season) => season.id === 2)?.is_current).toBe(1);

      const second = await createSeason(
        ctx,
        seasonInput({ name: "2027 Fall", slug: "2027-fall" }),
      );
      expect(second.id).toBe(3);
    });

    it("validates fields and duplicate slugs", async () => {
      await expectMutationError(
        createSeason(ctx, seasonInput({ name: "" })),
        "VALIDATION_ERROR",
        /season name/i,
      );
      await expectMutationError(
        createSeason(
          ctx,
          seasonInput({ start_date: "2027-06-01", end_date: "2027-02-01" }),
        ),
        "VALIDATION_ERROR",
        /end date/i,
      );
      await expectMutationError(
        createSeason(ctx, seasonInput({ points_win: "-1" })),
        "VALIDATION_ERROR",
        /points for a win/i,
      );
      await expectMutationError(
        createSeason(ctx, seasonInput({ tiebreakers: ["wins", "wins"] })),
        "VALIDATION_ERROR",
        /once/i,
      );
      await expectMutationError(
        createSeason(ctx, seasonInput({ slug: "2026-fall" })),
        "CONFLICT",
      );
    });

    it("updates seasons and enforces current season uniqueness", async () => {
      const updated = await updateSeason(ctx, {
        ...seasonInput(),
        id: 1,
        is_current: true,
      });
      expect(updated.slug).toBe("2027-spring");
      const created = await createSeason(
        ctx,
        seasonInput({ slug: "2028-fall", is_current: true }),
      );
      const reloaded = await listSeasons(ctx);
      expect(reloaded.find((season) => season.id === 1)?.is_current).toBe(0);
      expect(
        reloaded.find((season) => season.id === created.id)?.is_current,
      ).toBe(1);
    });

    it("cascades season deletes across competitions, fixtures, stats, events, live rows, and rosters", async () => {
      await deleteSeason(ctx, { id: 1 });
      expect(await getAll(storage.seasons)).toHaveLength(0);
      expect(await getAll(storage.competitions)).toHaveLength(0);
      expect(await getAll(storage.matches)).toHaveLength(0);
      expect(await getAll(storage.player_match_stats)).toHaveLength(0);
      expect(await getAll(storage.match_events)).toHaveLength(0);
      expect(await getAll(storage.live_matches)).toHaveLength(0);
      expect(await getAll(storage.competition_memberships)).toHaveLength(0);
      expect(await getAll(storage.squad_members)).toHaveLength(0);
      expect(await getAll(storage.teams)).toHaveLength(3);
      expect(await getAll(storage.players)).toHaveLength(10);
    });
  });

  describe("competitions", () => {
    beforeEach(async () => {
      await createSeason(ctx, seasonInput());
    });

    it("creates competitions with memberships and unique names/slugs per season", async () => {
      const created = await createCompetition(ctx, competitionInput());
      expect(created.id).toBe(2);
      expect(created.team_ids).toEqual([1, 2]);
      await expectMutationError(
        createCompetition(
          ctx,
          competitionInput({
            name: "Cup",
            slug: "cup",
            team_ids: [999],
          }),
        ),
        "VALIDATION_ERROR",
      );
      await expectMutationError(
        createCompetition(ctx, competitionInput({ slug: "premier-division" })),
        "CONFLICT",
      );
      // Same slug in another season is allowed.
      const other = await createCompetition(
        ctx,
        competitionInput({
          season_id: "1",
          slug: "premier-division",
          name: "Premier Division",
        }),
      );
      expect(other.season_id).toBe(1);
    });

    it("updates memberships by diffing and moves fixtures when the season changes", async () => {
      const created = await createCompetition(ctx, competitionInput());
      const addedMatch = await createMatch(
        ctx,
        matchInput({ competition_id: String(created.id) }),
      );
      expect(addedMatch.season_id).toBe(2);

      const updated = await updateCompetition(ctx, {
        ...competitionInput(),
        id: created.id,
        team_ids: [2, 3],
        season_id: "1",
        name: "Premier Division",
        slug: "premier-division",
      });
      expect(updated.team_ids).toEqual([2, 3]);
      expect(updated.season_id).toBe(1);
      const memberships = await getAll(storage.competition_memberships);
      expect(
        memberships
          .filter((entry) => entry.competition_id === created.id)
          .map((entry) => entry.team_id)
          .sort(),
      ).toEqual([2, 3]);
      const moved = (await listMatches(ctx)).find(
        (match) => match.id === addedMatch.id,
      );
      expect(moved?.season_id).toBe(1);

      await deleteCompetition(ctx, { id: created.id });
      expect(
        (await listMatches(ctx)).some((match) => match.id === addedMatch.id),
      ).toBe(false);
    });

    it("lists competitions with team memberships", async () => {
      await createCompetition(ctx, competitionInput());
      const competitions = await listCompetitions(ctx);
      expect(competitions.find((entry) => entry.id === 2)?.team_ids).toEqual([
        1, 2,
      ]);
    });
  });

  describe("venues", () => {
    it("creates, updates, and deletes venues while detaching teams and fixtures", async () => {
      const created = await createVenue(ctx, {
        name: "Eastside Park",
        slug: "",
        city: "Springfield",
        latitude: "39.7817",
        longitude: "-89.6501",
      });
      expect(created.slug).toBe("eastside-park");
      expect(created.id).toBe(4);
      expect(created).toMatchObject({
        latitude: 39.7817,
        longitude: -89.6501,
      });

      const updated = await updateVenue(ctx, {
        id: created.id,
        name: "Eastside Sports Park",
        slug: "eastside-sports-park",
      });
      expect(updated.name).toBe("Eastside Sports Park");
      // Coordinates are preserved when an update omits them.
      expect(updated).toMatchObject({
        latitude: 39.7817,
        longitude: -89.6501,
      });

      const cleared = await updateVenue(ctx, {
        id: created.id,
        name: "Eastside Sports Park",
        slug: "eastside-sports-park",
        latitude: "",
        longitude: "",
      });
      expect(cleared.latitude).toBeNull();
      expect(cleared.longitude).toBeNull();

      await expectMutationError(
        createVenue(ctx, {
          name: "Bad Latitude",
          slug: "bad-latitude",
          latitude: "91",
          longitude: "0",
        }),
        "VALIDATION_ERROR",
        /latitude/i,
      );
      await expectMutationError(
        createVenue(ctx, {
          name: "Partial Coordinates",
          slug: "partial-coordinates",
          latitude: "39.78",
          longitude: "",
        }),
        "VALIDATION_ERROR",
        /both latitude and longitude/i,
      );
      await expectMutationError(
        createVenue(ctx, {
          name: "Bad Longitude",
          slug: "bad-longitude",
          latitude: "0",
          longitude: "west",
        }),
        "VALIDATION_ERROR",
        /longitude/i,
      );

      await deleteVenue(ctx, { id: 1 });
      const team = await storage.teams.get("1");
      expect(team?.home_venue_id).toBeNull();
      const match = await storage.matches.get("1");
      expect(match?.venue_id).toBeNull();
    });
  });

  describe("teams", () => {
    it("creates teams with crest metadata and validates URLs", async () => {
      const created = await createTeam(ctx, teamInput());
      expect(created.id).toBe(4);
      expect(created.crest_updated_at).toBe(clock.value);
      await expectMutationError(
        createTeam(ctx, teamInput({ slug: "eastside-rovers" })),
        "CONFLICT",
      );
      await expectMutationError(
        createTeam(
          ctx,
          teamInput({
            slug: "bad-crest",
            name: "Bad Crest",
            crest_url: "javascript:alert(1)",
          }),
        ),
        "VALIDATION_ERROR",
        /crest url/i,
      );
    });

    it("updates crest timestamps only when crest fields change", async () => {
      const created = await createTeam(ctx, teamInput());
      clock.value = "2026-12-18T10:00:00.000Z";
      const unchanged = await updateTeam(ctx, {
        ...teamInput(),
        id: created.id,
      });
      expect(unchanged.crest_updated_at).toBe("2026-12-17T10:00:00.000Z");
      clock.value = "2026-12-19T10:00:00.000Z";
      const changed = await updateTeam(ctx, {
        ...teamInput(),
        id: created.id,
        crest_url: "/_emdash/api/media/file/new-crest.png",
      });
      expect(changed.crest_updated_at).toBe("2026-12-19T10:00:00.000Z");
    });

    it("blocks deleting teams with fixtures and removes memberships for unused teams", async () => {
      await expectMutationError(
        deleteTeam(ctx, { id: 1 }),
        "CONFLICT",
        /fixtures/i,
      );
      const created = await createTeam(ctx, teamInput());
      await createCompetition(
        ctx,
        competitionInput({
          season_id: "1",
          name: "County Cup",
          slug: "county-cup",
          kind: "cup",
          team_ids: [created.id],
        }),
      );
      await deleteTeam(ctx, { id: created.id });
      expect(
        (await listTeams(ctx)).some((team) => team.id === created.id),
      ).toBe(false);
      expect(
        (await getAll(storage.competition_memberships)).some(
          (membership) => membership.team_id === created.id,
        ),
      ).toBe(false);
    });
  });

  describe("matches", () => {
    it("creates fixtures with normalized kickoff and denormalized season", async () => {
      const created = await createMatch(ctx, matchInput());
      expect(created.id).toBe(5);
      expect(created.kickoff_at).toBe("2026-10-03T18:00:00");
      expect(created.season_id).toBe(1);
      expect(created.status).toBe("scheduled");
      expect(created.home_score).toBeNull();
    });

    it("validates teams, kicks, and completed scores", async () => {
      await expectMutationError(
        createMatch(ctx, matchInput({ home_team_id: "1", away_team_id: "1" })),
        "VALIDATION_ERROR",
        /different/i,
      );
      await expectMutationError(
        createMatch(ctx, matchInput({ competition_id: "999" })),
        "VALIDATION_ERROR",
      );
      await expectMutationError(
        createMatch(ctx, matchInput({ kickoff_at: "not-a-date" })),
        "VALIDATION_ERROR",
        /kickoff/i,
      );
      await expectMutationError(
        createMatch(
          ctx,
          matchInput({ status: "completed", home_score: "", away_score: "1" }),
        ),
        "VALIDATION_ERROR",
        /home score/i,
      );
      const completed = await createMatch(
        ctx,
        matchInput({
          status: "completed",
          home_score: "2",
          away_score: "1",
          home_team_id: "1",
          away_team_id: "3",
        }),
      );
      expect(completed).toMatchObject({
        status: "completed",
        home_score: 2,
        away_score: 1,
      });
    });

    it("clears scores for non-completed statuses and removes live state on finalization", async () => {
      const updated = await updateMatch(ctx, {
        ...matchInput({ competition_id: "1" }),
        id: 3,
        status: "postponed",
        home_score: "2",
        away_score: "1",
      });
      expect(updated.status).toBe("postponed");
      expect(updated.home_score).toBeNull();
      expect(updated.away_score).toBeNull();

      const liveUpdated = await updateMatch(ctx, {
        ...matchInput({ competition_id: "1" }),
        id: 4,
        home_team_id: "1",
        away_team_id: "2",
        status: "completed",
        home_score: "3",
        away_score: "0",
      });
      expect(liveUpdated.status).toBe("completed");
      expect(await storage.live_matches.get("4")).toBeNull();
    });

    it("updates public standings immediately after a result is entered", async () => {
      const context = await resolvePublicContext(
        storage,
        new URL("https://example.test/table"),
      );
      const before = await getStandingsForCompetition(
        storage,
        context.season!,
        context.competition!,
      );
      expect(before.find((row) => row.teamId === 1)?.played).toBe(1);

      await updateMatch(ctx, {
        ...matchInput(),
        id: 3,
        home_team_id: "1",
        away_team_id: "3",
        status: "completed",
        home_score: "2",
        away_score: "0",
      });

      const after = await getStandingsForCompetition(
        storage,
        context.season!,
        context.competition!,
      );
      const riverside = after.find((row) => row.teamId === 1);
      expect(riverside).toMatchObject({
        played: 2,
        won: 2,
        goalsFor: 4,
        goalsAgainst: 1,
        points: 6,
      });
      const northside = after.find((row) => row.teamId === 3);
      expect(northside).toMatchObject({
        played: 2,
        lost: 1,
        drawn: 1,
        points: 1,
      });
    });

    it("deletes fixtures with their box scores, events, and live state", async () => {
      await deleteMatch(ctx, { id: 4 });
      expect(await storage.matches.get("4")).toBeNull();
      expect(await storage.live_matches.get("4")).toBeNull();
      expect((await getAll(storage.match_events)).length).toBe(0);
      await deleteMatch(ctx, { id: 1 });
      expect(
        (await getAll(storage.player_match_stats)).filter(
          (stat) => stat.match_id === 1,
        ),
      ).toHaveLength(0);
      await expectMutationError(deleteMatch(ctx, { id: 999 }), "NOT_FOUND");
    });
  });
});
