import { describe, expect, it } from "vitest";
import { buildEventTimeline, type TimelineEventInput } from "./live-timeline";

function event(overrides: Partial<TimelineEventInput>): TimelineEventInput {
  return {
    id: 1,
    minute: 10,
    stoppageMinute: 0,
    teamId: 1,
    teamName: "Riverside Athletic",
    eventType: "goal",
    playerName: null,
    assistName: null,
    ...overrides,
  };
}

describe("buildEventTimeline", () => {
  it("puts home events left, away events right, runs the score, and adds a half-time divider", () => {
    const events = [
      event({ id: 1, minute: 12, teamId: 1, playerName: "Sam Rivera" }),
      event({
        id: 2,
        minute: 24,
        teamId: 2,
        teamName: "Harbor City",
        playerName: "Owen Patel",
      }),
      event({ id: 3, minute: 38, teamId: 1, playerName: "Sam Rivera" }),
      event({
        id: 4,
        minute: 51,
        teamId: 2,
        teamName: "Harbor City",
        playerName: null,
      }),
      event({
        id: 5,
        minute: 60,
        teamId: 1,
        playerName: "Sam Rivera",
        assistName: "Casey Morgan",
      }),
    ];

    const items = buildEventTimeline(events, 1, 2);

    expect(
      items.map((item) =>
        item.kind === "divider" ? item.label : `${item.side}:${item.primary}`,
      ),
    ).toEqual([
      "home:Sam Rivera (3 - 2)",
      "away:Harbor City (2 - 2)",
      "HT 2 - 1",
      "home:Sam Rivera (2 - 1)",
      "away:Owen Patel (1 - 1)",
      "home:Sam Rivera (1 - 0)",
    ]);
    const latest = items[0];
    expect(latest.kind === "event" && latest.secondary).toBe(
      "assist by Casey Morgan",
    );
  });

  it("formats card events and team-only cards", () => {
    const items = buildEventTimeline(
      [
        event({
          id: 1,
          minute: 67,
          teamId: 1,
          eventType: "yellow_card",
          playerName: "Sam Rivera",
        }),
        event({
          id: 2,
          minute: 90,
          stoppageMinute: 3,
          teamId: 2,
          teamName: "Harbor City",
          eventType: "red_card",
        }),
      ],
      1,
      2,
    );
    expect(items[0]).toMatchObject({
      kind: "event",
      side: "away",
      icon: "red_card",
      minute: 90,
      stoppageMinute: 3,
      primary: "Harbor City",
      secondary: "Red card",
    });
    expect(items[1]).toMatchObject({
      kind: "event",
      side: "home",
      icon: "yellow_card",
      primary: "Sam Rivera",
      secondary: "Yellow card",
    });
  });

  it("handles penalty scored and penalty saved events", () => {
    const items = buildEventTimeline(
      [
        event({
          id: 1,
          minute: 20,
          teamId: 1,
          eventType: "penalty_scored",
          playerName: "Sam Rivera",
        }),
        event({
          id: 2,
          minute: 35,
          teamId: 2,
          teamName: "Harbor City",
          eventType: "penalty_saved",
          playerName: "Alex Kim",
        }),
      ],
      1,
      2,
    );
    expect(items[0]).toMatchObject({
      kind: "event",
      side: "away",
      icon: "penalty_saved",
      primary: "Alex Kim",
      secondary: "Penalty saved",
      secondaryIcon: null,
    });
    expect(items[1]).toMatchObject({
      kind: "event",
      side: "home",
      icon: "penalty_scored",
      primary: "Sam Rivera (1 - 0)",
      secondary: "Penalty scored",
      secondaryIcon: null,
    });
  });

  it("returns an empty timeline when there are no events", () => {
    expect(buildEventTimeline([], 1, 2)).toEqual([]);
  });
});
