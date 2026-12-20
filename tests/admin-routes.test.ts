import { beforeEach, describe, expect, it } from "vitest";
import type { RouteContext } from "emdash";
import { adminRoutes } from "../src/routes/admin-routes";
import { seedSampleLeague } from "../src/seed";
import type { LeagueStorage } from "../src/storage/league-storage";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import { createFakeKV, type FakeKV } from "./helpers/fake-kv";

function fakeSettings() {
  return {
    get: async () => null,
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
  method = "POST",
): RouteContext<unknown> {
  return {
    storage: storage as unknown as RouteContext["storage"],
    kv: kv as unknown as RouteContext["kv"],
    settings: fakeSettings(),
    request: new Request(
      "https://example.test/_emdash/api/plugins/lower-league-manager/admin",
      {
        method,
        headers: { "content-type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify(input),
      },
    ),
    input,
    plugin: { id: "lower-league-manager", version: "0.4.0" },
  } as unknown as RouteContext<unknown>;
}

async function callAdmin(
  routeName: keyof typeof adminRoutes,
  storage: LeagueStorage,
  kv: FakeKV,
  input: unknown = {},
) {
  const route = adminRoutes[routeName];
  const handler = route.handler as unknown as (
    ctx: RouteContext<unknown>,
  ) => Promise<unknown>;
  return handler(
    routeContext(
      storage,
      kv,
      input,
      route.methods?.[0] === "GET" ? "GET" : "POST",
    ),
  );
}

describe("admin routes", () => {
  let storage: LeagueStorage;
  let kv: FakeKV;

  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
    kv = createFakeKV();
  });

  it("declares private routes usable by Editors and Admins", () => {
    for (const route of Object.values(adminRoutes)) {
      expect(route.public).toBeUndefined();
      // EmDash maps plugins:read to Editor (40) and above, so Editors can
      // manage league data without full Admin privileges.
      expect(route.permission).toBe("plugins:read");
    }
    expect(adminRoutes["admin/seasons/list"].methods).toEqual(["GET"]);
    expect(adminRoutes["admin/seasons/create"].methods).toEqual(["POST"]);
    expect(adminRoutes["admin/seasons/create"].request).toEqual({
      body: "json",
    });
  });

  it("lists and creates seasons with allocated IDs", async () => {
    const listed = (await callAdmin("admin/seasons/list", storage, kv)) as {
      seasons: Array<{ id: number }>;
    };
    expect(listed.seasons).toHaveLength(1);

    const created = (await callAdmin("admin/seasons/create", storage, kv, {
      name: "2027 Spring",
      slug: "2027-spring",
      start_date: "2027-02-01",
      end_date: "2027-05-31",
      is_current: true,
      points_win: "3",
      points_draw: "1",
      points_loss: "0",
      tiebreakers: ["goal_difference", "goals_scored"],
    })) as { season: { id: number; is_current: number } };
    expect(created.season.id).toBe(2);
    expect(created.season.is_current).toBe(1);
  });

  it("returns structured application errors for validation and conflicts", async () => {
    const invalid = (await callAdmin("admin/seasons/create", storage, kv, {
      name: "",
      slug: "",
      start_date: "",
      end_date: "",
      is_current: false,
      points_win: "3",
      points_draw: "1",
      points_loss: "0",
      tiebreakers: [],
    })) as {
      ok: false;
      error: { code: string; message: string; errors: string[] };
    };
    expect(invalid.ok).toBe(false);
    expect(invalid.error.code).toBe("VALIDATION_ERROR");
    expect(invalid.error.errors.length).toBeGreaterThan(0);

    const conflict = (await callAdmin("admin/teams/create", storage, kv, {
      name: "Duplicate",
      slug: "harbor-city",
    })) as { ok: false; error: { code: string; message: string } };
    expect(conflict.ok).toBe(false);
    expect(conflict.error.code).toBe("CONFLICT");
    expect(conflict.error.message).toMatch(/already exists/i);
  });

  it("creates, updates, and deletes a fixture through admin routes", async () => {
    const created = (await callAdmin("admin/matches/create", storage, kv, {
      competition_id: "1",
      matchweek: "5",
      home_team_id: "1",
      away_team_id: "3",
      venue_id: "1",
      kickoff_at: "2026-10-03T18:00",
      status: "completed",
      home_score: "1",
      away_score: "0",
      notes: "Admin route test",
    })) as { match: { id: number; home_score: number } };
    expect(created.match.id).toBe(5);
    expect(created.match.home_score).toBe(1);

    const listed = (await callAdmin("admin/matches/list", storage, kv)) as {
      matches: Array<{ id: number }>;
      live_match_ids: number[];
    };
    expect(listed.matches.some((match) => match.id === 5)).toBe(true);
    expect(listed.live_match_ids).toEqual([4]);

    const updated = (await callAdmin("admin/matches/update", storage, kv, {
      id: 5,
      competition_id: "1",
      matchweek: "5",
      home_team_id: "1",
      away_team_id: "3",
      venue_id: "1",
      kickoff_at: "2026-10-03T18:00",
      status: "postponed",
      home_score: "",
      away_score: "",
      notes: "",
    })) as { match: { status: string; home_score: number | null } };
    expect(updated.match).toMatchObject({
      status: "postponed",
      home_score: null,
    });

    const deleted = (await callAdmin("admin/matches/delete", storage, kv, {
      id: 5,
    })) as {
      id: number;
    };
    expect(deleted.id).toBe(5);
  });

  it("lists competitions with memberships and updates memberships through routes", async () => {
    const listed = (await callAdmin(
      "admin/competitions/list",
      storage,
      kv,
    )) as {
      competitions: Array<{ id: number; team_ids: number[] }>;
    };
    expect(listed.competitions[0]?.team_ids).toEqual([1, 2, 3]);

    await callAdmin("admin/competitions/update", storage, kv, {
      id: 1,
      season_id: "1",
      name: "4th Division",
      slug: "4th-division",
      kind: "league",
      description: "Updated description",
      display_order: "0",
      team_ids: [1, 3],
    });
    const after = (await callAdmin("admin/competitions/list", storage, kv)) as {
      competitions: Array<{
        id: number;
        team_ids: number[];
        description: string | null;
      }>;
    };
    expect(after.competitions[0]).toMatchObject({
      team_ids: [1, 3],
      description: "Updated description",
    });
  });

  it("runs CSV imports in dry-run and apply modes through the admin route", async () => {
    const encoder = new TextEncoder();
    const seasonsCsv = [
      "id,name,slug,start_date,end_date,is_current,points_win,points_draw,points_loss,tiebreakers",
      '4,Imported Season,imported-season,2026-08-15,2026-11-30,0,3,1,0,"[""goal_difference"",""goals_scored""]"',
    ].join("\n");
    const entries = [
      {
        name: "files",
        kind: "file",
        filename: "seasons.csv",
        bytes: encoder.encode(seasonsCsv),
      },
    ];
    const dryRun = (await callAdmin("admin/import/run", storage, kv, {
      entries: [...entries, { name: "dry_run", kind: "text", value: "true" }],
    })) as {
      report: {
        ok: boolean;
        dryRun: boolean;
        totals: { imported: number };
      };
      formatted: string;
    };
    expect(dryRun.report).toMatchObject({
      ok: true,
      dryRun: true,
      totals: { imported: 1 },
    });
    expect(dryRun.formatted).toContain("dry run");
    expect(await storage.seasons.get("4")).toBeNull();

    const applied = (await callAdmin("admin/import/run", storage, kv, {
      entries: [...entries, { name: "dry_run", kind: "text", value: "false" }],
    })) as { report: { ok: boolean; dryRun: boolean } };
    expect(applied.report).toMatchObject({ ok: true, dryRun: false });
    expect(await storage.seasons.get("4")).toMatchObject({
      name: "Imported Season",
      slug: "imported-season",
    });

    const unknown = (await callAdmin("admin/import/run", storage, kv, {
      entries: [
        {
          name: "files",
          kind: "file",
          filename: "mystery.csv",
          bytes: encoder.encode("id,name\n1,Test\n"),
        },
      ],
    })) as { ok: false; error: { code: string; message: string } };
    expect(unknown.ok).toBe(false);
    expect(unknown.error.code).toBe("VALIDATION_ERROR");
    expect(unknown.error.message).toMatch(/Unknown import file/i);
  });

  it("lists teams and venues", async () => {
    const teams = (await callAdmin("admin/teams/list", storage, kv)) as {
      teams: Array<{ name: string }>;
    };
    expect(teams.teams.map((team) => team.name)).toContain(
      "Riverside Athletic",
    );
    const venues = (await callAdmin("admin/venues/list", storage, kv)) as {
      venues: Array<{ name: string }>;
    };
    expect(venues.venues.map((venue) => venue.name)).toContain(
      "Riverside Park",
    );
  });
});
