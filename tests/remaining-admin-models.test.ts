import { beforeEach, describe, expect, it } from "vitest";
import type { RouteContext } from "emdash";
import {
  createBoxScore,
  createPlayer,
  createRosterEntry,
  deletePlayer,
  deleteRosterEntry,
  listPlayers,
  listRosterEntries,
  updateBoxScore,
  updatePlayer,
  updateRosterEntry,
  createSeason,
} from "../src/mutations";
import { MutationError } from "../src/mutations/errors";
import { adminRoutes } from "../src/routes/admin-routes";
import { seedSampleLeague } from "../src/seed";
import { getAll } from "../src/storage/league-storage";
import type { LeagueStorage } from "../src/storage/league-storage";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import {
  createFakeKV,
  createMutationContext,
  type FakeKV,
} from "./helpers/fake-kv";
import type { MutationContext } from "../src/mutations/context";

const playerInput = (overrides: Record<string, unknown> = {}) => ({
  first_name: "Riley",
  last_name: "Chen",
  display_name: "",
  slug: "riley-chen",
  position: "MF",
  photo_url: "",
  photo_consent: false,
  bio: "",
  is_active: true,
  ...overrides,
});

const boxInput = (overrides: Record<string, unknown> = {}) => ({
  match_id: "2",
  player_id: "6",
  team_id: "2",
  started: true,
  minutes_played: "90",
  goals: "0",
  assists: "0",
  yellow_cards: "0",
  red_cards: "0",
  clean_sheet: "on",
  goals_conceded: "0",
  ...overrides,
});

describe("remaining admin models", () => {
  let storage: LeagueStorage;
  let ctx: MutationContext;
  let kv: FakeKV;

  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
    kv = createFakeKV();
    ctx = createMutationContext(storage, kv, {
      value: "2026-12-17T10:00:00.000Z",
    });
  });

  it("creates players with consent and active validation", async () => {
    const created = await createPlayer(ctx, playerInput());
    expect(created.id).toBe(11);
    await expect(
      createPlayer(
        ctx,
        playerInput({
          first_name: "Bad",
          slug: "bad-photo",
          photo_url: "/x.png",
          photo_consent: false,
        }),
      ),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && /consent/i.test(e.message),
    );
    await expect(
      createPlayer(ctx, playerInput({ slug: "alex-kim" })),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && e.code === "CONFLICT",
    );
    const updated = await updatePlayer(ctx, {
      id: created.id,
      ...playerInput({ photo_url: "/riley.png", photo_consent: true }),
    });
    expect(updated.photo_consent).toBe(1);
    expect((await listPlayers(ctx)).some((p) => p.slug === "riley-chen")).toBe(
      true,
    );
  });

  it("validates player nationality and photo media IDs and preserves them on partial updates", async () => {
    const created = await createPlayer(
      ctx,
      playerInput({
        slug: "riley-chen",
        nationality: "England",
        photo_url: "/riley.png",
        photo_media_id: "media-riley",
        photo_consent: true,
      }),
    );
    expect(created.nationality).toBe("GB-ENG");
    expect(created.photo_media_id).toBe("media-riley");

    await expect(
      createPlayer(
        ctx,
        playerInput({ slug: "bad-nationality", nationality: "Atlantis" }),
      ),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError &&
        e.code === "VALIDATION_ERROR" &&
        /nationality/i.test(e.message),
    );

    // Updating without nationality/photo_media_id keeps existing values.
    const updated = await updatePlayer(ctx, {
      id: created.id,
      first_name: "Riley",
      last_name: "Chen",
      slug: "riley-chen",
      position: "MF",
      photo_url: "/riley.png",
      photo_consent: true,
    });
    expect(updated.nationality).toBe("GB-ENG");
    expect(updated.photo_media_id).toBe("media-riley");

    const cleared = await updatePlayer(ctx, {
      id: created.id,
      first_name: "Riley",
      last_name: "Chen",
      slug: "riley-chen",
      position: "MF",
      nationality: "",
      photo_url: "",
      photo_media_id: "",
      photo_consent: false,
    });
    expect(cleared.nationality).toBeNull();
    expect(cleared.photo_media_id).toBeNull();
  });

  it("serializes concurrent mutations and releases the lock after conflicts", async () => {
    const seasonInput = (slug: string) => ({
      name: `Concurrent ${slug}`,
      slug,
      start_date: "2028-01-01",
      end_date: "2028-05-01",
      is_current: false,
      points_win: 3,
      points_draw: 1,
      points_loss: 0,
      tiebreakers: ["goal_difference"],
    });
    const results = await Promise.allSettled([
      createSeason(ctx, seasonInput("concurrent-season")),
      createSeason(ctx, seasonInput("concurrent-season")),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({
      reason: expect.objectContaining({ code: "CONFLICT" }),
    });
    const seasons = await storage.seasons.query({
      where: { slug: "concurrent-season" },
    });
    expect(seasons.items).toHaveLength(1);

    // A failed locked mutation must still release the lock for the next write.
    const before = await kv.getVersioned<number>("state:cache:read:generation");
    const next = await createSeason(ctx, seasonInput("after-conflict"));
    expect(next.slug).toBe("after-conflict");
    const after = await kv.getVersioned<number>("state:cache:read:generation");
    expect(after?.value ?? 0).toBeGreaterThan(before?.value ?? 0);
  });

  it("cascades player deletion through rosters, stats, and events", async () => {
    await deletePlayer(ctx, { id: 3 });
    expect(await storage.players.get("3")).toBeNull();
    expect(
      (await getAll(storage.squad_members)).some(
        (entry) => entry.player_id === 3,
      ),
    ).toBe(false);
    expect(
      (await getAll(storage.player_match_stats)).some(
        (entry) => entry.player_id === 3,
      ),
    ).toBe(false);
    const event = (await getAll(storage.match_events)).find(
      (entry) => entry.id === 1,
    );
    expect(event?.player_id).toBeNull();
  });

  it("adds roster entries with unique shirt numbers per team and season", async () => {
    const entry = await createRosterEntry(ctx, {
      season_id: "1",
      team_id: "3",
      player_id: "3",
      shirt_number: "7",
    });
    expect(entry.shirt_key).toBe("1:3:7");
    await expect(
      createRosterEntry(ctx, {
        season_id: "1",
        team_id: "3",
        player_id: "4",
        shirt_number: "7",
      }),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && e.code === "CONFLICT",
    );
    const updated = await updateRosterEntry(ctx, {
      season_id: "1",
      team_id: "3",
      player_id: "3",
      shirt_number: "8",
    });
    expect(updated.shirt_number).toBe("8");
    expect(
      (await listRosterEntries(ctx)).some(
        (e) => e.season_id === 1 && e.player_id === 3,
      ),
    ).toBe(true);
    await deleteRosterEntry(ctx, {
      season_id: "1",
      team_id: "3",
      player_id: "3",
    });
    expect(
      (await listRosterEntries(ctx)).some(
        (e) => e.season_id === 1 && e.team_id === 3 && e.player_id === 3,
      ),
    ).toBe(false);
  });

  it("accepts 0 and 00 as distinct shirt numbers and rejects invalid formats", async () => {
    const zero = await createRosterEntry(ctx, {
      season_id: "1",
      team_id: "3",
      player_id: "4",
      shirt_number: "0",
    });
    expect(zero.shirt_number).toBe("0");
    expect(zero.shirt_key).toBe("1:3:0");
    const doubleZero = await createRosterEntry(ctx, {
      season_id: "1",
      team_id: "3",
      player_id: "3",
      shirt_number: "00",
    });
    expect(doubleZero.shirt_number).toBe("00");
    expect(doubleZero.shirt_key).toBe("1:3:00");
    await expect(
      createRosterEntry(ctx, {
        season_id: "1",
        team_id: "3",
        player_id: "1",
        shirt_number: "00",
      }),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && e.code === "CONFLICT",
    );
    await expect(
      createRosterEntry(ctx, {
        season_id: "1",
        team_id: "3",
        player_id: "1",
        shirt_number: "01",
      }),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /0, 00, or 1-99/.test(e.message),
    );
    await expect(
      createRosterEntry(ctx, {
        season_id: "1",
        team_id: "3",
        player_id: "1",
        shirt_number: "100",
      }),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /0, 00, or 1-99/.test(e.message),
    );
  });

  it("records and updates box scores for completed matches only", async () => {
    const score = await createBoxScore(ctx, boxInput());
    expect(score).toMatchObject({
      match_id: 2,
      player_id: 6,
      team_id: 2,
      clean_sheet: 1,
    });
    await expect(createBoxScore(ctx, boxInput())).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && e.code === "CONFLICT",
    );
    await expect(
      createBoxScore(ctx, boxInput({ match_id: "3" })),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /completed/i.test(e.message),
    );
    await expect(
      createBoxScore(ctx, boxInput({ team_id: "1" })),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /playing in this match/i.test(e.message),
    );
    const updated = await updateBoxScore(
      ctx,
      boxInput({ goals: "2", minutes_played: "75" }),
    );
    expect(updated).toMatchObject({ goals: 2, minutes_played: 75 });
  });

  it("exposes player, roster, and box-score admin routes to Editors", async () => {
    for (const name of [
      "admin/players/list",
      "admin/rosters/list",
      "admin/box-scores/list",
    ]) {
      const route = adminRoutes[name as keyof typeof adminRoutes];
      expect(route.permission).toBe("plugins:read");
      expect(route.public).toBeUndefined();
    }
    const settings = {
      get: async () => null,
      getVersioned: async () => null,
      compareAndSet: async () => ({ applied: false }),
      compareAndDelete: async () => ({ applied: false }),
      set: async () => {},
      delete: async () => false,
      list: async () => [],
    };
    const routeCtx = {
      storage: storage as unknown as RouteContext["storage"],
      kv: kv as unknown as RouteContext["kv"],
      settings,
      request: new Request("https://example.test/admin", { method: "GET" }),
      input: {},
      plugin: { id: "lower-league-manager", version: "0.5.0" },
    } as unknown as RouteContext<unknown>;
    const handler = adminRoutes["admin/players/list"].handler as unknown as (
      c: RouteContext<unknown>,
    ) => Promise<{ players: unknown[] }>;
    const result = await handler(routeCtx);
    expect(result.players.length).toBeGreaterThan(0);
  });
});
