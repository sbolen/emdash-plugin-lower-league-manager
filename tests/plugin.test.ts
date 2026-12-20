import { describe, expect, it } from "vitest";
import {
  createPlugin,
  lowerLeagueManagerPlugin,
  PLUGIN_ID,
  PLUGIN_VERSION,
  STORAGE_COLLECTIONS,
} from "../src";
import { syncLeagueStorageIndexes } from "../src/server";
import { readPluginSettings, resolvePluginSettings } from "../src/settings";

describe("plugin definition", () => {
  it("exports a native plugin descriptor with matching identity", () => {
    const descriptor = lowerLeagueManagerPlugin();
    expect(descriptor).toMatchObject({
      id: PLUGIN_ID,
      version: PLUGIN_VERSION,
      format: "native",
      entrypoint: "emdash-plugin-lower-league-manager",
      adminEntry: "emdash-plugin-lower-league-manager/admin",
    });
    expect(descriptor.id).toBe("lower-league-manager");
  });

  it("registers storage, routes, and settings schema", () => {
    const plugin = createPlugin();
    expect(plugin.id).toBe(PLUGIN_ID);
    expect(plugin.version).toBe(PLUGIN_VERSION);
    expect(plugin.storage).toBe(STORAGE_COLLECTIONS);
    expect(plugin.admin.settingsSchema?.defaultSeasonSlug).toMatchObject({
      type: "string",
    });
    expect(plugin.admin.entry).toBe("emdash-plugin-lower-league-manager/admin");
    expect(plugin.admin.pages?.map((page) => page.path)).toEqual(["/"]);
    expect(plugin.admin.pages?.[0]?.label).toBe("Lower League Manager");
    expect(plugin.routes.standings.public).toBe(true);
    expect(plugin.routes.status.public).toBeUndefined();
    expect(plugin.routes["admin/seasons/create"].public).toBeUndefined();
    expect(plugin.routes["admin/seasons/create"].permission).toBe(
      "plugins:read",
    );
    expect(plugin.hooks).toEqual({});
  });

  it("declares private JSON POST routes for each MCP tool", () => {
    const plugin = createPlugin();
    const toolNames = Object.keys(plugin.mcp?.tools ?? {});
    expect(toolNames).toEqual([
      "league_summary",
      "standings",
      "fixtures",
      "player_stats",
      "live_matches",
      "list_players",
      "schedule_fixture",
      "record_match_result",
    ]);
    for (const tool of Object.values(plugin.mcp?.tools ?? {})) {
      const route = plugin.routes[tool.route];
      expect(route).toBeDefined();
      expect(route.public).toBeUndefined();
      expect(route.methods).toEqual(["POST"]);
      expect(route.request?.body).toBe("json");
      expect(route.permission).toBe("plugins:read");
      expect(tool.description.length).toBeGreaterThan(10);
    }
    expect(plugin.mcp?.tools.record_match_result?.destructive).toBe(true);
  });

  it("declares unique indexes for the constraints storage can express", () => {
    expect(STORAGE_COLLECTIONS.seasons.uniqueIndexes).toContain("slug");
    expect(STORAGE_COLLECTIONS.teams.uniqueIndexes).toContain("slug");
    expect(STORAGE_COLLECTIONS.players.uniqueIndexes).toContain("slug");
    expect(
      STORAGE_COLLECTIONS.competition_memberships.uniqueIndexes,
    ).toContainEqual(["competition_id", "team_id"]);
    expect(STORAGE_COLLECTIONS.squad_members.uniqueIndexes).toContainEqual([
      "season_id",
      "team_id",
      "player_id",
    ]);
    expect(STORAGE_COLLECTIONS.squad_members.uniqueIndexes).toContain(
      "shirt_key",
    );
    expect(STORAGE_COLLECTIONS.player_match_stats.uniqueIndexes).toContainEqual(
      ["match_id", "player_id"],
    );
  });
  it("can trigger storage index sync for the plugin through a host runtime", async () => {
    const calls: Array<string | undefined> = [];
    const ok = await syncLeagueStorageIndexes({
      async ensureStorageIndexesSynced(pluginId?: string) {
        calls.push(pluginId);
        return true;
      },
    });
    expect(ok).toBe(true);
    expect(calls).toEqual([PLUGIN_ID]);

    let scheduledRuns = 0;
    const fallback = await syncLeagueStorageIndexes({
      async runScheduledTasks() {
        scheduledRuns += 1;
      },
    });
    expect(fallback).toBe(true);
    expect(scheduledRuns).toBe(1);
  });
});

describe("plugin settings", () => {
  it("applies defaults when settings are missing or invalid", () => {
    expect(resolvePluginSettings({})).toEqual({
      defaultSeasonSlug: null,
      defaultCompetitionSlug: null,
      liveRefreshSeconds: 12,
      leagueCrestUrl: null,
      leagueCrestMediaId: null,
    });
    expect(
      resolvePluginSettings({
        defaultSeasonSlug: " 2026-fall ",
        liveRefreshSeconds: 999,
      }),
    ).toEqual({
      defaultSeasonSlug: "2026-fall",
      defaultCompetitionSlug: null,
      liveRefreshSeconds: 12,
      leagueCrestUrl: null,
      leagueCrestMediaId: null,
    });
  });

  it("reads settings through EmDash's settings access", async () => {
    const values: Record<string, unknown> = {
      defaultCompetitionSlug: "4th-division",
      liveRefreshSeconds: 30,
    };
    const settings = {
      get: async <T>(key: string) => (values[key] as T | undefined) ?? null,
      getVersioned: async () => null,
      compareAndSet: async () => ({ applied: false as const }),
      compareAndDelete: async () => ({ applied: false }),
      set: async () => {},
      delete: async () => false,
      list: async () => [],
    };
    expect(await readPluginSettings(settings)).toEqual({
      defaultSeasonSlug: null,
      defaultCompetitionSlug: "4th-division",
      liveRefreshSeconds: 30,
      leagueCrestUrl: null,
      leagueCrestMediaId: null,
    });
  });
});
