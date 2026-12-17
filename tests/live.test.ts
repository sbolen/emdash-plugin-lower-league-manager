import { beforeEach, describe, expect, it } from "vitest";
import {
  addLiveEvent,
  cancelLiveMatch,
  finishLiveMatch,
  getLiveConsoleState,
  startLiveMatch,
  undoLiveEvent,
} from "../src/mutations";
import { MutationError } from "../src/mutations/errors";
import { seedSampleLeague } from "../src/seed";
import { getAll } from "../src/storage/league-storage";
import {
  getMatchLiveSnapshot,
  getPlayerStatsForCompetition,
  getStandingsForCompetition,
  resolvePublicContext,
} from "../src/lib/public-data";
import { buildEventTimeline } from "../src/lib/live-timeline";
import { createMemoryLeagueStorage } from "./helpers/memory-storage";
import { createFakeKV, createMutationContext } from "./helpers/fake-kv";
import type { LeagueStorage } from "../src/storage/league-storage";
import type { MutationContext } from "../src/mutations/context";

describe("live matchday mutations", () => {
  let storage: LeagueStorage;
  let ctx: MutationContext;
  beforeEach(async () => {
    storage = createMemoryLeagueStorage();
    await seedSampleLeague(storage);
    ctx = createMutationContext(storage, createFakeKV(), {
      value: "2026-09-19T18:00:00.000Z",
    });
  });

  it("starts a scheduled match only once and rejects non-scheduled matches", async () => {
    const live = await startLiveMatch(ctx, { match_id: 3 });
    expect(live).toMatchObject({ match_id: 3, home_score: 0, away_score: 0 });
    await expect(startLiveMatch(ctx, { match_id: 3 })).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && e.code === "CONFLICT",
    );
    await expect(startLiveMatch(ctx, { match_id: 1 })).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /scheduled/i.test(e.message),
    );
  });

  it("records events, updates live score and stats, and undoes events", async () => {
    await startLiveMatch(ctx, { match_id: 3 });
    const added = await addLiveEvent(ctx, {
      match_id: 3,
      team_id: 1,
      event_type: "goal",
      player_id: 3,
      related_player_id: 4,
      minute: 12,
      stoppage_minute: 0,
    });
    expect(added.event).toMatchObject({
      event_type: "goal",
      player_id: 3,
      related_player_id: 4,
    });
    expect(added.live).toMatchObject({ home_score: 1, away_score: 0 });
    let stat = await storage.player_match_stats.get("3:3");
    expect(stat).toMatchObject({ goals: 1, assists: 0 });
    expect(await storage.player_match_stats.get("3:4")).toMatchObject({
      assists: 1,
    });

    const snapshot = await getLiveConsoleState(ctx, { match_id: 3 });
    expect(snapshot).toMatchObject({
      status: "live",
      homeScore: 1,
      awayScore: 0,
    });
    expect(snapshot.events).toHaveLength(1);

    const undone = await undoLiveEvent(ctx, {
      match_id: 3,
      event_id: added.event.id,
    });
    expect(undone.live).toMatchObject({ home_score: 0, away_score: 0 });
    stat = await storage.player_match_stats.get("3:3");
    expect(stat?.goals).toBe(0);
    expect(await storage.match_events.get(String(added.event.id))).toBeNull();
  });

  it("validates live event fields and requires a live match", async () => {
    await expect(
      addLiveEvent(ctx, {
        match_id: 3,
        team_id: 1,
        event_type: "goal",
        minute: 10,
      }),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /start the match/i.test(e.message),
    );
    await startLiveMatch(ctx, { match_id: 3 });
    await expect(
      addLiveEvent(ctx, {
        match_id: 3,
        team_id: 2,
        event_type: "goal",
        minute: 10,
      }),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof MutationError && /playing in this match/i.test(e.message),
    );
    await expect(
      addLiveEvent(ctx, {
        match_id: 3,
        team_id: 1,
        event_type: "yellow_card",
        related_player_id: 4,
        minute: 10,
      }),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && /assist/i.test(e.message),
    );
  });

  it("finishes a live match by copying its score and publishing standings", async () => {
    await startLiveMatch(ctx, { match_id: 3 });
    await addLiveEvent(ctx, {
      match_id: 3,
      team_id: 3,
      event_type: "goal",
      player_id: 9,
      minute: 20,
    });
    const finished = await finishLiveMatch(ctx, { match_id: 3 });
    expect(finished).toMatchObject({
      status: "completed",
      home_score: 0,
      away_score: 1,
    });
    expect(await storage.live_matches.get("3")).toBeNull();
    const snapshot = await getMatchLiveSnapshot(storage, 3);
    expect(snapshot).toMatchObject({
      status: "completed",
      homeScore: 0,
      awayScore: 1,
    });
    expect(snapshot?.events).toHaveLength(1);

    const context = await resolvePublicContext(
      storage,
      new URL("https://example.test/table"),
    );
    const standings = await getStandingsForCompetition(
      storage,
      context.season!,
      context.competition!,
    );
    expect(standings.find((row) => row.teamId === 3)).toMatchObject({
      played: 2,
      won: 1,
      points: 4,
    });
    const playerStats = await getPlayerStatsForCompetition(
      storage,
      context.season!,
      context.competition!,
    );
    expect(playerStats.find((row) => row.playerId === 9)?.goals).toBe(1);
  });

  it("cancels a live match and removes live events and live stats", async () => {
    await startLiveMatch(ctx, { match_id: 3 });
    await addLiveEvent(ctx, {
      match_id: 3,
      team_id: 1,
      event_type: "yellow_card",
      player_id: 3,
      minute: 25,
    });
    await cancelLiveMatch(ctx, { match_id: 3 });
    expect(await storage.live_matches.get("3")).toBeNull();
    expect(
      (await getAll(storage.match_events)).some(
        (event) => event.match_id === 3,
      ),
    ).toBe(false);
    expect(
      (await getAll(storage.player_match_stats)).some(
        (stat) => stat.match_id === 3,
      ),
    ).toBe(false);
    const match = await storage.matches.get("3");
    expect(match).toMatchObject({
      status: "scheduled",
      home_score: null,
      away_score: null,
    });
  });

  it("turns a second yellow card into a red card and blocks further cards", async () => {
    await startLiveMatch(ctx, { match_id: 3 });
    const first = await addLiveEvent(ctx, {
      match_id: 3,
      team_id: 1,
      event_type: "yellow_card",
      player_id: 3,
      minute: 30,
    });
    expect(first.events).toHaveLength(1);
    const second = await addLiveEvent(ctx, {
      match_id: 3,
      team_id: 1,
      event_type: "yellow_card",
      player_id: 3,
      minute: 55,
    });
    expect(second.events).toHaveLength(2);
    expect(second.events[1]).toMatchObject({
      event_type: "red_card",
      reason: "second_yellow",
      related_event_id: second.event.id,
      player_id: 3,
    });
    expect(await storage.player_match_stats.get("3:3")).toMatchObject({
      yellow_cards: 2,
      red_cards: 1,
    });
    const snapshot = await getLiveConsoleState(ctx, { match_id: 3 });
    expect(
      snapshot.events.some(
        (event) =>
          event.eventType === "red_card" && event.reason === "second_yellow",
      ),
    ).toBe(true);
    const timeline = buildEventTimeline(snapshot.events, 1, 3);
    expect(
      timeline.some(
        (item) =>
          item.kind === "event" &&
          item.secondary === "Red card (second yellow)",
      ),
    ).toBe(true);

    await expect(
      addLiveEvent(ctx, {
        match_id: 3,
        team_id: 1,
        event_type: "yellow_card",
        player_id: 3,
        minute: 70,
      }),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && e.code === "CONFLICT",
    );
    await expect(
      addLiveEvent(ctx, {
        match_id: 3,
        team_id: 1,
        event_type: "yellow_card",
        player_id: 3,
        minute: 70,
      }),
    ).rejects.toSatisfy(
      (e: unknown) => e instanceof MutationError && /sent off/i.test(e.message),
    );

    const undone = await undoLiveEvent(ctx, {
      match_id: 3,
      event_id: second.event.id,
    });
    expect(undone.removed_event_ids).toEqual(
      second.events.map((event) => event.id),
    );
    expect(await storage.player_match_stats.get("3:3")).toMatchObject({
      yellow_cards: 1,
      red_cards: 0,
    });
    expect(
      (await getLiveConsoleState(ctx, { match_id: 3 })).events,
    ).toHaveLength(1);
  });
});
