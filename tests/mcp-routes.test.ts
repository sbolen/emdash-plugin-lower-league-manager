import { beforeEach, describe, expect, it } from "vitest";
import { PluginRouteError, type RouteContext } from "emdash";
import { mcpRoutes, mcpToolInputs } from "../src/routes/mcp-routes";
import { seedSampleLeague } from "../src/seed";
import type { LeagueStorage } from "../src/storage/league-storage";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import { createFakeKV, type FakeKV } from "./helpers/fake-kv";

function fakeSettings(values: Record<string, unknown> = {}) {
  return {
    get: async <T>(key: string) => (values[key] as T | undefined) ?? null,
    getVersioned: async () => null,
    compareAndSet: async () => ({ applied: false }),
    compareAndDelete: async () => ({ applied: false }),
    set: async () => {},
    delete: async () => false,
    list: async () => [],
  };
}

function routeContext(
  storage: LeagueStorage,
  kv: FakeKV,
  input: unknown,
): RouteContext<unknown> {
  return {
    storage: storage as unknown as RouteContext["storage"],
    kv: kv as unknown as RouteContext["kv"],
    settings: fakeSettings(),
    request: new Request(
      "https://example.test/_emdash/api/plugins/lower-league-manager/mcp",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      },
    ),
    input,
    plugin: { id: "lower-league-manager", version: "0.4.0" },
  } as unknown as RouteContext<unknown>;
}

async function callMcp(
  routeName: keyof typeof mcpRoutes,
  storage: LeagueStorage,
  kv: FakeKV,
  input: unknown = {},
) {
  const route = mcpRoutes[routeName]!;
  const handler = route.handler as unknown as (
    ctx: RouteContext<unknown>,
  ) => Promise<unknown>;
  return handler(routeContext(storage, kv, input));
}

describe("MCP tool routes", () => {
  let storage: LeagueStorage;
  let kv: FakeKV;

  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
    kv = createFakeKV();
  });

  it("returns a league summary and live matches", async () => {
    const summary = (await callMcp("mcp/summary", storage, kv)) as {
      plugin: { id: string; version: string };
      season: { slug: string };
      competition: { slug: string };
      teams: Array<{ name: string }>;
      activePlayers: number;
      liveMatches: Array<{ id: number }>;
    };
    expect(summary.plugin.id).toBe("lower-league-manager");
    expect(summary.season.slug).toBe("2026-fall");
    expect(summary.competition.slug).toBe("4th-division");
    expect(summary.teams.map((team) => team.name)).toContain(
      "Riverside Athletic",
    );
    expect(summary.activePlayers).toBeGreaterThan(0);
    expect(summary.liveMatches.map((match) => match.id)).toEqual([4]);

    const live = (await callMcp("mcp/live-matches", storage, kv)) as {
      liveMatches: Array<{ id: number; homeScore: number }>;
    };
    expect(live.liveMatches[0]).toMatchObject({ id: 4, homeScore: 1 });
  });

  it("exposes standings, fixtures, player stats, and players matching public data", async () => {
    const standings = (await callMcp("mcp/standings", storage, kv)) as {
      standings: Array<{ teamName: string }>;
    };
    expect(standings.standings.map((row) => row.teamName)).toEqual([
      "Riverside Athletic",
      "Northside FC",
      "Harbor City",
    ]);

    const fixtures = (await callMcp("mcp/fixtures", storage, kv, {
      team: "riverside-athletic",
      opponent: "harbor-city",
    })) as {
      filters: { team: string; opponent: string };
      matches: Array<{ id: number }>;
    };
    expect(fixtures.filters).toEqual({
      team: "riverside-athletic",
      opponent: "harbor-city",
    });
    expect(fixtures.matches.map((match) => match.id)).toEqual([1, 4]);

    const stats = (await callMcp("mcp/player-stats", storage, kv, {
      season: "2026-fall",
      competition: "4th-division",
    })) as { players: Array<{ playerSlug: string }> };
    expect(stats.players.some((row) => row.playerSlug === "sam-rivera")).toBe(
      true,
    );

    const players = (await callMcp("mcp/list-players", storage, kv)) as {
      players: Array<{
        slug: string;
        nationality: string | null;
        photoUrl: string | null;
        active: boolean;
      }>;
    };
    expect(
      players.players.find((player) => player.slug === "sam-rivera"),
    ).toMatchObject({
      nationality: "US",
      photoUrl: "/photos/sam-rivera.png",
      active: true,
    });
    expect(
      players.players.find((player) => player.slug === "owen-patel")?.photoUrl,
    ).toBeNull();
  });

  it("schedules a fixture and records a result with validation", async () => {
    const scheduled = (await callMcp("mcp/schedule-fixture", storage, kv, {
      competition_id: 1,
      home_team_id: 1,
      away_team_id: 3,
      kickoff_at: "2026-10-10T15:00",
      matchweek: 6,
      notes: "Created through MCP",
    })) as { match: { id: number; status: string; season_id: number } };
    expect(scheduled.match).toMatchObject({
      id: 5,
      status: "scheduled",
      season_id: 1,
    });

    const completed = (await callMcp("mcp/record-match-result", storage, kv, {
      match_id: 5,
      home_score: 3,
      away_score: 1,
    })) as {
      match: { status: string; home_score: number; away_score: number };
    };
    expect(completed.match).toMatchObject({
      status: "completed",
      home_score: 3,
      away_score: 1,
    });

    await expect(
      callMcp("mcp/record-match-result", storage, kv, {
        match_id: 4,
        home_score: 1,
        away_score: 1,
      }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof PluginRouteError &&
        error.status === 409 &&
        error.code === "CONFLICT",
    );

    await expect(
      callMcp("mcp/record-match-result", storage, kv, {
        match_id: 999,
        home_score: 1,
        away_score: 0,
      }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof PluginRouteError &&
        error.status === 404 &&
        error.code === "NOT_FOUND",
    );

    await expect(
      callMcp("mcp/schedule-fixture", storage, kv, {
        competition_id: 1,
        home_team_id: 1,
        away_team_id: 1,
        kickoff_at: "2026-10-10T15:00",
      }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof PluginRouteError &&
        error.status === 400 &&
        error.code === "VALIDATION_ERROR",
    );
  });

  it("rejects unknown input fields and exposes strict zod tool schemas", async () => {
    await expect(
      callMcp("mcp/standings", storage, kv, { season: "2026-fall", extra: 1 }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof PluginRouteError && error.status === 400,
    );
    expect(
      mcpToolInputs.scheduleFixture.safeParse({
        competition_id: 1,
        home_team_id: 1,
        away_team_id: 2,
        kickoff_at: "2026-10-10T15:00",
      }).success,
    ).toBe(true);
    expect(
      mcpToolInputs.recordMatchResult.safeParse({
        match_id: 1,
        home_score: -1,
        away_score: 0,
      }).success,
    ).toBe(false);
  });
});
