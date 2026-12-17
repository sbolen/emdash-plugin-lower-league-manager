export type TimelineEventType =
  "goal" | "penalty_scored" | "penalty_saved" | "yellow_card" | "red_card";

export interface TimelineEventInput {
  id: number;
  minute: number;
  stoppageMinute: number;
  teamId: number;
  teamName: string;
  eventType: TimelineEventType;
  reason?: string | null;
  playerName: string | null;
  assistName: string | null;
}

export interface TimelineEventItem {
  kind: "event";
  id: number;
  side: "home" | "away";
  icon: TimelineEventType;
  minute: number;
  stoppageMinute: number;
  primary: string;
  secondary: string | null;
  secondaryIcon: "cleat" | null;
}

export interface TimelineDividerItem {
  kind: "divider";
  label: string;
}

export type TimelineItem = TimelineEventItem | TimelineDividerItem;

export const GOAL_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.2l4.2 3-1.6 5h-5.2l-1.6-5 4.2-3z"/><path d="M12 3v4.2M4.1 9.7l3.7 1.1M19.9 9.7l-3.7 1.1M7.2 19l2.2-3.8M16.8 19l-2.2-3.8"/></svg>';

export const CLEAT_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6.5c0 .8.7 1.5 1.5 1.5H20c.6-2.4.2-4.7-1.2-6.5-.7-.9-1.9-1.3-3-1.1-2.3.4-4.2 1.7-5.8 3.4-1.1 1.2-2.3 2.4-3.7 2.4H3z"/><path d="M5 15v2.5M9 15v2.5M13 15v2.5M17 15v2.5M20 15v2"/><path d="M10.2 9.8l1.4 1.1M12.1 8.4l1.3 1M14.1 7.2l1.2.9"/></svg>';

export const PENALTY_SCORED_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V5h16v14"/><path d="M7 8.5h10M7 11.5h10M4 19h16"/><circle cx="14" cy="14" r="2.1"/><path d="M7.5 14h3.2M9.2 12.5l1.5 1.5-1.5 1.5"/></svg>';

export const PENALTY_SAVED_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V5h16v14"/><path d="M7 8.5h10M7 11.5h10M4 19h16"/><circle cx="15" cy="13.5" r="2.1"/><path d="M13.5 11.8l-2.4-1.6M12.6 15.2l-2.4 1.6M17.1 13.5h2.4"/></svg>';

/**
 * Build a Fotmob-style timeline: newest events first, home events on the left,
 * away events on the right, running score on goals, and a half-time divider
 * between second-half and first-half events.
 */
export function buildEventTimeline(
  events: TimelineEventInput[],
  homeTeamId: number,
  awayTeamId: number,
): TimelineItem[] {
  const sorted = [...events].sort(
    (left, right) =>
      left.minute - right.minute ||
      left.stoppageMinute - right.stoppageMinute ||
      left.id - right.id,
  );

  let homeScore = 0;
  let awayScore = 0;
  let halfHome = 0;
  let halfAway = 0;

  const annotated: TimelineEventItem[] = sorted.map((event) => {
    const side: "home" | "away" =
      event.teamId === homeTeamId
        ? "home"
        : event.teamId === awayTeamId
          ? "away"
          : "home";
    let scoreAfter: string | null = null;
    const isScoringEvent =
      event.eventType === "goal" || event.eventType === "penalty_scored";
    if (isScoringEvent) {
      if (side === "home") {
        homeScore += 1;
        if (event.minute <= 45) {
          halfHome += 1;
        }
      } else {
        awayScore += 1;
        if (event.minute <= 45) {
          halfAway += 1;
        }
      }
      scoreAfter = `${homeScore} - ${awayScore}`;
    }

    let primary: string;
    let secondary: string | null = null;
    let secondaryIcon: "cleat" | null = null;
    if (event.eventType === "goal" || event.eventType === "penalty_scored") {
      primary = `${event.playerName ?? event.teamName}${scoreAfter ? ` (${scoreAfter})` : ""}`;
      if (event.eventType === "penalty_scored") {
        secondary = "Penalty scored";
      } else {
        secondary = event.assistName ? `assist by ${event.assistName}` : null;
        secondaryIcon = event.assistName ? "cleat" : null;
      }
    } else if (event.eventType === "penalty_saved") {
      primary = event.playerName ?? event.teamName;
      secondary = "Penalty saved";
    } else {
      primary = event.playerName ?? event.teamName;
      secondary =
        event.eventType === "yellow_card"
          ? "Yellow card"
          : event.reason === "second_yellow"
            ? "Red card (second yellow)"
            : "Red card";
    }

    return {
      kind: "event",
      id: event.id,
      side,
      icon: event.eventType,
      minute: event.minute,
      stoppageMinute: event.stoppageMinute,
      primary,
      secondary,
      secondaryIcon,
    };
  });

  const secondHalf = annotated.filter((event) => event.minute > 45).reverse();
  const firstHalf = annotated.filter((event) => event.minute <= 45).reverse();
  const items: TimelineItem[] = [...secondHalf];

  if (secondHalf.length > 0) {
    items.push({ kind: "divider", label: `HT ${halfHome} - ${halfAway}` });
  }
  items.push(...firstHalf);
  return items;
}
