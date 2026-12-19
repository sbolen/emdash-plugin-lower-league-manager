import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  getLegacyRouteDefinitions,
  getStarterThemeRoutes,
  getThemeVirtualConfig,
  lowerLeagueManagerTheme,
  resolveLowerLeagueManagerThemeOptions,
  THEME_VIRTUAL_CONFIG_ID,
} from "../src/theme";
import { resolveLegacyPublicRedirect } from "../src/lib/legacy-routes";
import { loadTeamCrestUrl } from "../src/server";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

interface InjectedRoute {
  pattern: string;
  entrypoint: string | URL;
}

describe("packaged starter theme integration", () => {
  it("resolves default root paths and legacy paths", () => {
    const options = resolveLowerLeagueManagerThemeOptions();
    expect(options.base).toBe("");
    expect(options.title).toBe("League");
    expect(options.starterTheme).toBe(true);
    expect(options.legacyRoutes).toBe(true);
    expect(options.paths).toMatchObject({
      table: "/table",
      fixtures: "/fixtures",
      teams: "/teams",
      players: "/players",
      playerStats: "/player-stats",
      teamStats: "/team-stats",
      live: "/live",
      fixturesIcs: "/fixtures.ics",
      apiBase: "/_emdash/api/plugins/lower-league-manager",
    });
    expect(options.legacyPaths).toEqual({
      apiBase: "/api/public",
      fixturesIcs: "/fixtures.ics",
      crestBase: "/crests",
    });
  });

  it("mounts starter pages under a base prefix and points legacy paths elsewhere", () => {
    const options = resolveLowerLeagueManagerThemeOptions({
      base: "league/",
      title: "Forest Park Rangers",
      legacy: {
        apiBase: "legacy/api",
        fixturesIcs: "calendar.ics",
        crestBase: "team-crests/",
      },
    });
    expect(options.base).toBe("/league");
    expect(options.title).toBe("Forest Park Rangers");
    expect(options.paths).toMatchObject({
      table: "/league/table",
      fixtures: "/league/fixtures",
      teams: "/league/teams",
      players: "/league/players",
      playerStats: "/league/player-stats",
      teamStats: "/league/team-stats",
      live: "/league/live",
      fixturesIcs: "/calendar.ics",
    });
    expect(options.legacyPaths).toEqual({
      apiBase: "/legacy/api",
      fixturesIcs: "/calendar.ics",
      crestBase: "/team-crests",
    });
    expect(
      getStarterThemeRoutes(options).map((route) => route.pattern),
    ).toEqual([
      "/league/table",
      "/league/fixtures",
      "/league/teams",
      "/league/teams/[slug]",
      "/league/players",
      "/league/players/[slug]",
      "/league/player-stats",
      "/league/team-stats",
      "/league/live",
      "/league/live/[id]",
    ]);
    expect(getLegacyRouteDefinitions(options)).toEqual([
      {
        pattern: "/legacy/api/[...path]",
        file: "legacy/api-public.ts",
        kind: "endpoint",
      },
      {
        pattern: "/calendar.ics",
        file: "legacy/fixtures-ics.ts",
        kind: "endpoint",
      },
      {
        pattern: "/team-crests/[id]",
        file: "legacy/crests/[id].ts",
        kind: "endpoint",
      },
    ]);
  });

  it("uses the plugin ICS route when legacy routes are disabled and validates paths", () => {
    const options = resolveLowerLeagueManagerThemeOptions({
      legacyRoutes: false,
    });
    expect(options.paths.fixturesIcs).toBe(
      "/_emdash/api/plugins/lower-league-manager/ics/fixtures",
    );
    expect(getThemeVirtualConfig(options).legacyPaths).toBeNull();
    expect(() =>
      resolveLowerLeagueManagerThemeOptions({
        legacy: { fixturesIcs: "/" },
      }),
    ).toThrow("legacy.fixturesIcs cannot be the site root");
  });

  it("injects routes pointing at packaged files that exist", () => {
    const integration = lowerLeagueManagerTheme({ base: "/league" });
    const hook = integration.hooks["astro:config:setup"]!;
    const injected: InjectedRoute[] = [];
    let vitePlugins: unknown[] = [];
    const updateConfig = (config: { vite?: { plugins?: unknown[] } }) => {
      vitePlugins = config.vite?.plugins ?? [];
      return config as never;
    };
    hook({
      injectRoute: (route: InjectedRoute) => injected.push(route),
      updateConfig,
    } as never);

    expect(injected.map((route) => route.pattern)).toEqual([
      "/league/table",
      "/league/fixtures",
      "/league/teams",
      "/league/teams/[slug]",
      "/league/players",
      "/league/players/[slug]",
      "/league/player-stats",
      "/league/team-stats",
      "/league/live",
      "/league/live/[id]",
      "/api/public/[...path]",
      "/fixtures.ics",
      "/crests/[id]",
    ]);
    for (const route of injected) {
      const entry = route.entrypoint.toString();
      expect(existsSync(entry)).toBe(true);
      expect(entry.startsWith(packageRoot)).toBe(true);
    }
    expect(vitePlugins).toHaveLength(1);
    const plugin = vitePlugins[0] as {
      resolveId: (id: string) => string | null;
      load: (id: string) => string | null;
    };
    const resolved = plugin.resolveId(THEME_VIRTUAL_CONFIG_ID);
    expect(resolved).toBe(`\0${THEME_VIRTUAL_CONFIG_ID}`);
    const source = plugin.load(resolved!);
    expect(source).toContain('"/league/table"');
    expect(source).toContain('"title":"League"');
  });

  it("can inject only legacy parity routes", () => {
    const integration = lowerLeagueManagerTheme({
      starterTheme: false,
      legacyRoutes: true,
    });
    const hook = integration.hooks["astro:config:setup"]!;
    const injected: InjectedRoute[] = [];
    hook({
      injectRoute: (route: InjectedRoute) => injected.push(route),
      updateConfig: (config: unknown) => config,
    } as never);
    expect(injected.map((route) => route.pattern)).toEqual([
      "/api/public/[...path]",
      "/fixtures.ics",
      "/crests/[id]",
    ]);
  });
});

describe("legacy URL parity helpers", () => {
  it("maps legacy JSON and CSV paths and preserves query parameters", () => {
    const params = new URLSearchParams({
      season: "2026-fall",
      competition: "4th-division",
    });
    expect(resolveLegacyPublicRedirect("standings", params)).toEqual({
      target:
        "/_emdash/api/plugins/lower-league-manager/standings?season=2026-fall&competition=4th-division",
      live: false,
    });
    expect(resolveLegacyPublicRedirect("standings.csv", params)?.target).toBe(
      "/_emdash/api/plugins/lower-league-manager/csv/standings?season=2026-fall&competition=4th-division",
    );
    expect(
      resolveLegacyPublicRedirect("fixtures.csv", "team=riverside")?.target,
    ).toBe(
      "/_emdash/api/plugins/lower-league-manager/csv/fixtures?team=riverside",
    );
    expect(
      resolveLegacyPublicRedirect("/api/public/player-stats")?.target,
    ).toBe("/_emdash/api/plugins/lower-league-manager/player-stats");
    expect(resolveLegacyPublicRedirect("team-stats.csv")?.target).toBe(
      "/_emdash/api/plugins/lower-league-manager/csv/team-stats",
    );
  });

  it("maps legacy live match paths and unknown paths", () => {
    expect(resolveLegacyPublicRedirect("matches/42/live", "foo=bar")).toEqual({
      target:
        "/_emdash/api/plugins/lower-league-manager/live?foo=bar&matchId=42",
      live: true,
    });
    expect(
      resolveLegacyPublicRedirect("/api/public/matches/7/live/")?.target,
    ).toBe("/_emdash/api/plugins/lower-league-manager/live?matchId=7");
    expect(resolveLegacyPublicRedirect("unknown")).toBeNull();
    expect(resolveLegacyPublicRedirect("")).toBeNull();
    expect(resolveLegacyPublicRedirect("matches/not-a-number/live")).toBeNull();
  });

  it("supports a custom plugin API base", () => {
    expect(
      resolveLegacyPublicRedirect("standings", "", {
        pluginApiBase: "/custom/api/",
      })?.target,
    ).toBe("/custom/api/standings");
  });

  it("resolves versioned team crest URLs for legacy /crests/[id]", async () => {
    const storage = createMemoryLeagueStorage();
    await storage.teams.put("7", {
      id: 7,
      name: "Riverside Athletic",
      slug: "riverside-athletic",
      short_name: "RIV",
      home_venue_id: null,
      notes: null,
      crest_media_id: "media-7",
      crest_url: "/_emdash/api/media/file/crest-7.png",
      crest_updated_at: "2026-11-02T12:00:00.000Z",
      created_at: "2026-11-01T12:00:00.000Z",
      updated_at: "2026-11-01T12:00:00.000Z",
    });
    expect(await loadTeamCrestUrl("7", storage)).toBe(
      "/_emdash/api/media/file/crest-7.png?v=2026-11-02T12%3A00%3A00.000Z",
    );
    expect(await loadTeamCrestUrl("not-a-number", storage)).toBeNull();
    expect(await loadTeamCrestUrl("999", storage)).toBeNull();
  });
});
