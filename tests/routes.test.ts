import { beforeEach, describe, expect, it } from "vitest";
import type { SettingsAccess } from "emdash";
import type { RouteContext } from "emdash";
import type { PluginResponse, PluginRouteQuery } from "emdash/plugin";
import { bumpReadCacheVersion } from "../src/lib/read-cache";
import { publicRoutes } from "../src/routes/public-routes";
import { seedSampleLeague } from "../src/seed";
import type { LeagueStorage } from "../src/storage/league-storage";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import { createFakeKV, type FakeKV } from "./helpers/fake-kv";

function fakeSettings(values: Record<string, unknown> = {}): SettingsAccess {
  return {
    async get<T>(key: string) {
      return (values[key] as T | undefined) ?? null;
    },
    async getVersioned() {
      return null;
    },
    async compareAndSet() {
      return { applied: false };
    },
    async compareAndDelete() {
      return { applied: false };
    },
    async set() {},
    async delete() {
      return false;
    },
    async list() {
      return [];
    },
  };
}

function context(
  storage: LeagueStorage,
  url: string,
  settings: Record<string, unknown> = {},
  kv?: FakeKV,
): RouteContext<PluginRouteQuery> {
  return {
    storage: storage as unknown as RouteContext["storage"],
    kv: kv as unknown as RouteContext["kv"],
    settings: fakeSettings(settings),
    request: new Request(url),
    input: {},
    plugin: { id: "lower-league-manager", version: "0.3.1" },
  } as unknown as RouteContext<PluginRouteQuery>;
}

async function callRoute(
  name: string,
  storage: LeagueStorage,
  url: string,
  settings: Record<string, unknown> = {},
  kv?: FakeKV,
) {
  const route = publicRoutes[name as keyof typeof publicRoutes];
  const handler = route.handler as unknown as (
    ctx: RouteContext<PluginRouteQuery>,
  ) => Promise<unknown>;
  return handler(context(storage, url, settings, kv));
}

function jsonBody(response: unknown): Record<string, unknown> {
  const raw = response as PluginResponse;
  expect(raw.body?.kind).toBe("text");
  return JSON.parse(
    raw.body?.kind === "text" ? raw.body.value : "{}",
  ) as Record<string, unknown>;
}

function header(response: unknown, name: string): string | undefined {
  const raw = response as PluginResponse;
  return raw.headers.find(
    ([key]) => key.toLowerCase() === name.toLowerCase(),
  )?.[1];
}

describe("public plugin routes", () => {
  let storage: LeagueStorage;

  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
  });

  it("marks read routes public and configures caching", () => {
    for (const name of [
      "standings",
      "player-stats",
      "team-stats",
      "fixtures",
      "csv/standings",
      "csv/fixtures",
      "csv/player-stats",
      "csv/team-stats",
    ]) {
      const route = publicRoutes[name as keyof typeof publicRoutes];
      expect(route.public).toBe(true);
      expect(route.methods).toEqual(["GET"]);
      expect(route.response).toBe("raw");
      expect(route.cacheControl).toBe("public, max-age=60");
    }
    expect(publicRoutes["ics/fixtures"].public).toBe(true);
    expect(publicRoutes["ics/fixtures"].cacheControl).toBe(
      "public, max-age=300",
    );
    expect(publicRoutes.live.cacheControl).toBe("no-store");
    expect(publicRoutes.status.public).toBeUndefined();
    expect(publicRoutes.status.permission).toBe("plugins:read");
  });

  it("returns standings as plain JSON matching the public API contract", async () => {
    const response = await callRoute(
      "standings",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/standings",
    );
    expect((response as PluginResponse).status).toBe(200);
    expect(header(response, "content-type")).toBe(
      "application/json; charset=utf-8",
    );
    const body = jsonBody(response);
    expect(body.season).toEqual({
      name: "2026 Fall",
      slug: "2026-fall",
      isCurrent: true,
    });
    expect(body.scoring).toEqual({ win: 3, draw: 1, loss: 0 });
    expect(
      (body.standings as Array<{ teamName: string }>).map(
        (row) => row.teamName,
      ),
    ).toEqual(["Riverside Athletic", "Northside FC", "Harbor City"]);
  });

  it("returns 404 JSON when no data exists", async () => {
    const empty = createMemoryLeagueStorage();
    const response = await callRoute(
      "standings",
      empty,
      "https://example.test/_emdash/api/plugins/lower-league-manager/standings",
    );
    expect((response as PluginResponse).status).toBe(404);
    expect(jsonBody(response)).toEqual({
      error: "No competition data is available.",
    });
  });

  it("supports season and competition query parameters", async () => {
    const response = await callRoute(
      "player-stats",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/player-stats?season=2026-fall&competition=4th-division",
    );
    const body = jsonBody(response);
    expect(body.season).toEqual({ name: "2026 Fall", slug: "2026-fall" });
    expect(
      (body.players as Array<{ playerSlug: string }>).length,
    ).toBeGreaterThan(0);
  });

  it("returns fixtures with team filters", async () => {
    const response = await callRoute(
      "fixtures",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/fixtures?team=riverside-athletic&opponent=harbor-city",
    );
    const body = jsonBody(response);
    expect(body.filters).toEqual({
      team: "riverside-athletic",
      opponent: "harbor-city",
    });
    expect(
      (body.matches as Array<{ id: number }>).map((match) => match.id),
    ).toEqual([1, 4]);
  });

  it("returns team stats with only completed results", async () => {
    const response = await callRoute(
      "team-stats",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/team-stats",
    );
    const body = jsonBody(response);
    expect(
      (body.teams as Array<{ teamName: string }>).map((row) => row.teamName),
    ).toEqual(["Riverside Athletic", "Northside FC", "Harbor City"]);
    expect(
      (body.results as Array<{ status: string }>).every(
        (match) => match.status === "completed",
      ),
    ).toBe(true);
    expect(body.results).toHaveLength(2);
  });

  it("returns CSV downloads with headers and BOM", async () => {
    const response = await callRoute(
      "csv/standings",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/csv/standings",
    );
    expect((response as PluginResponse).status).toBe(200);
    expect(header(response, "content-type")).toBe("text/csv; charset=utf-8");
    expect(header(response, "content-disposition")).toContain(".csv");
    const raw = response as PluginResponse;
    const csv = raw.body?.kind === "text" ? raw.body.value : "";
    expect(csv.startsWith("\uFEFFPosition,Team,Played")).toBe(true);
    expect(csv).toContain("Riverside Athletic");
  });

  it("uses fixture filters in CSV filenames", async () => {
    const response = await callRoute(
      "csv/fixtures",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/csv/fixtures?team=riverside-athletic",
    );
    expect(header(response, "content-disposition")).toContain(
      "lower-league-manager_2026-fall_riverside-athletic_fixtures_",
    );
  });

  it("returns an iCalendar feed with team filters", async () => {
    const response = await callRoute(
      "ics/fixtures",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/ics/fixtures?team=riverside-athletic",
    );
    expect((response as PluginResponse).status).toBe(200);
    expect(header(response, "content-type")).toBe(
      "text/calendar; charset=utf-8",
    );
    const raw = response as PluginResponse;
    const ics = raw.body?.kind === "text" ? raw.body.value : "";
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("UID:match-1@lower-league-manager");
    expect(ics).toContain("SUMMARY:Riverside Athletic 2-1 Harbor City");
    expect(ics).not.toContain("UID:match-2@lower-league-manager");
  });

  it("returns live snapshots and 404s for invalid or missing matches", async () => {
    const ok = await callRoute(
      "live",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/live?matchId=4",
    );
    const body = jsonBody(ok);
    expect(body).toMatchObject({
      id: 4,
      status: "live",
      homeScore: 1,
      awayScore: 0,
    });

    const missing = await callRoute(
      "live",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/live?matchId=999",
    );
    expect((missing as PluginResponse).status).toBe(404);
    const invalid = await callRoute(
      "live",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/live?matchId=abc",
    );
    expect((invalid as PluginResponse).status).toBe(404);
  });

  it("applies default season settings when no query parameter is present", async () => {
    const response = await callRoute(
      "standings",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/standings",
      {
        defaultSeasonSlug: "missing-season",
        defaultCompetitionSlug: "4th-division",
      },
    );
    expect((response as PluginResponse).status).toBe(200);
  });

  it("caches successful public read models and invalidates them via the version counter", async () => {
    const kv = createFakeKV();
    const standingsUrl =
      "https://example.test/_emdash/api/plugins/lower-league-manager/standings";
    const first = jsonBody(
      await callRoute("standings", storage, standingsUrl, {}, kv),
    );
    expect((first.standings as Array<{ teamName: string }>)[0]?.teamName).toBe(
      "Riverside Athletic",
    );

    const team = await storage.teams.get("1");
    await storage.teams.put("1", { ...team!, name: "Riverside Renamed" });
    const cached = jsonBody(
      await callRoute("standings", storage, standingsUrl, {}, kv),
    );
    expect((cached.standings as Array<{ teamName: string }>)[0]?.teamName).toBe(
      "Riverside Athletic",
    );

    await bumpReadCacheVersion(kv);
    const refreshed = jsonBody(
      await callRoute("standings", storage, standingsUrl, {}, kv),
    );
    expect(
      (refreshed.standings as Array<{ teamName: string }>)[0]?.teamName,
    ).toBe("Riverside Renamed");

    // Live snapshots must never be served from the read-model cache.
    const liveUrl =
      "https://example.test/_emdash/api/plugins/lower-league-manager/live?matchId=4";
    const liveBefore = jsonBody(
      await callRoute("live", storage, liveUrl, {}, kv),
    );
    expect(liveBefore.homeScore).toBe(1);
    const live = await storage.live_matches.get("4");
    await storage.live_matches.put("4", { ...live!, home_score: 2 });
    const liveAfter = jsonBody(
      await callRoute("live", storage, liveUrl, {}, kv),
    );
    expect(liveAfter.homeScore).toBe(2);
  });

  it("returns settings from the private status route", async () => {
    const result = (await callRoute(
      "status",
      storage,
      "https://example.test/_emdash/api/plugins/lower-league-manager/status",
      {
        defaultSeasonSlug: "2026-fall",
        liveRefreshSeconds: 20,
      },
    )) as {
      ok: boolean;
      pluginId: string;
      settings: {
        defaultSeasonSlug: string | null;
        liveRefreshSeconds: number;
      };
    };
    expect(result.ok).toBe(true);
    expect(result.pluginId).toBe("lower-league-manager");
    expect(result.settings.defaultSeasonSlug).toBe("2026-fall");
    expect(result.settings.liveRefreshSeconds).toBe(20);
  });
});
