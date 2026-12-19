import {
  buildEventTimeline,
  CLEAT_ICON_SVG,
  GOAL_ICON_SVG,
  PENALTY_SAVED_ICON_SVG,
  PENALTY_SCORED_ICON_SVG,
  type TimelineEventInput,
  type TimelineEventType,
  type TimelineItem,
} from "./live-timeline";

interface LiveSnapshot {
  status: "scheduled" | "live" | "completed" | "postponed" | "cancelled";
  homeTeamId: number;
  awayTeamId: number;
  homeTeamName: string;
  awayTeamName: string;
  homeCrestUrl: string | null;
  awayCrestUrl: string | null;
  homeScore: number | null;
  awayScore: number | null;
  updatedAt: string;
  events: TimelineEventInput[];
}

const eventTypeLabels: Record<TimelineEventType, string> = {
  goal: "Goal",
  penalty_scored: "Penalty scored",
  penalty_saved: "Penalty saved",
  yellow_card: "Yellow card",
  red_card: "Red card",
};

function syncCrest(container: HTMLElement | null, url: string | null): void {
  if (!container) {
    return;
  }
  let image = container.querySelector<HTMLImageElement>(".live-team-crest");
  if (!url) {
    image?.remove();
    return;
  }
  if (!image) {
    image = document.createElement("img");
    image.className = "live-team-crest";
    image.alt = "";
    image.width = 64;
    image.height = 64;
    container.insertBefore(image, container.firstChild);
  }
  if (image.getAttribute("src") !== url) {
    image.src = url;
  }
}

const statusLabels: Record<LiveSnapshot["status"], string> = {
  scheduled: "Scheduled",
  live: "Live",
  completed: "Full time",
  postponed: "Postponed",
  cancelled: "Canceled",
};

function createEventIcon(icon: TimelineEventType): HTMLElement {
  if (
    icon === "goal" ||
    icon === "penalty_scored" ||
    icon === "penalty_saved"
  ) {
    const span = document.createElement("span");
    span.className = "event-icon";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML =
      icon === "goal"
        ? GOAL_ICON_SVG
        : icon === "penalty_scored"
          ? PENALTY_SCORED_ICON_SVG
          : PENALTY_SAVED_ICON_SVG;
    return span;
  }
  const span = document.createElement("span");
  span.className = `event-card ${icon === "yellow_card" ? "event-card--yellow" : "event-card--red"}`;
  span.setAttribute("aria-hidden", "true");
  return span;
}

function createContent(
  item: Extract<TimelineItem, { kind: "event" }>,
  side: "home" | "away",
): HTMLElement {
  const content = document.createElement("div");
  content.className = `event-content event-content--${side}${item.side !== side ? " event-content--empty" : ""}`;
  if (item.side === side) {
    const primary = document.createElement("span");
    primary.className = "event-primary";
    primary.textContent = item.primary;
    content.appendChild(primary);
    if (item.secondary) {
      const secondary = document.createElement("span");
      secondary.className = `event-secondary${item.secondaryIcon === "cleat" ? " event-assist" : ""}`;
      if (item.secondaryIcon === "cleat") {
        const icon = document.createElement("span");
        icon.className = "event-inline-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = CLEAT_ICON_SVG;
        secondary.appendChild(icon);
      }
      const text = document.createElement("span");
      text.textContent = item.secondary;
      secondary.appendChild(text);
      content.appendChild(secondary);
    }
  }
  return content;
}

function syncCards(root: HTMLElement, snapshot: LiveSnapshot): void {
  const sides: Array<["home" | "away", number]> = [
    ["home", snapshot.homeTeamId],
    ["away", snapshot.awayTeamId],
  ];
  for (const [side, teamId] of sides) {
    const teamEvents = snapshot.events.filter(
      (event) => event.teamId === teamId,
    );
    const yellows = teamEvents.filter(
      (event) => event.eventType === "yellow_card",
    ).length;
    const reds = teamEvents.filter((event) => event.eventType === "red_card");
    const cards = root.querySelector<HTMLElement>(
      `[data-live-cards="${side}"]`,
    );
    if (cards) cards.textContent = `🟨 ${yellows} · 🟥 ${reds.length}`;
    const dismissals = root.querySelector<HTMLElement>(
      `[data-live-dismissals="${side}"]`,
    );
    if (dismissals) {
      dismissals.textContent = reds.length
        ? `Sent off: ${reds.map((event) => `${event.playerName ?? event.teamName}${event.reason === "second_yellow" ? " (2nd yellow)" : ""}`).join(", ")}`
        : "";
    }
  }
}

function renderTimeline(timeline: HTMLElement, items: TimelineItem[]): void {
  timeline.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.className = "event-feed-empty hint";
    empty.textContent = "No events recorded yet.";
    timeline.appendChild(empty);
    return;
  }

  for (const item of items) {
    if (item.kind === "divider") {
      const divider = document.createElement("li");
      divider.className = "event-divider";
      const label = document.createElement("span");
      label.className = "event-divider-label";
      label.textContent = item.label;
      divider.appendChild(label);
      timeline.appendChild(divider);
      continue;
    }

    const row = document.createElement("li");
    row.className = `event-row event-row--${item.side}`;

    const leftContent = createContent(item, "home");
    const leftIconSlot = document.createElement("div");
    leftIconSlot.className = "event-icon-slot";
    if (item.side === "home") {
      leftIconSlot.appendChild(createEventIcon(item.icon));
    }

    const minute = document.createElement("div");
    minute.className = "event-minute";
    minute.setAttribute(
      "aria-label",
      `Minute ${item.minute}${item.stoppageMinute > 0 ? `+${item.stoppageMinute}` : ""}'`,
    );
    const minuteMain = document.createElement("span");
    minuteMain.textContent = `${item.minute}'`;
    minute.appendChild(minuteMain);
    if (item.stoppageMinute > 0) {
      const added = document.createElement("span");
      added.className = "event-minute-added";
      added.textContent = `+${item.stoppageMinute}`;
      minute.appendChild(added);
    }

    const rightIconSlot = document.createElement("div");
    rightIconSlot.className = "event-icon-slot";
    if (item.side === "away") {
      rightIconSlot.appendChild(createEventIcon(item.icon));
    }
    const rightContent = createContent(item, "away");

    row.appendChild(leftContent);
    row.appendChild(leftIconSlot);
    row.appendChild(minute);
    row.appendChild(rightIconSlot);
    row.appendChild(rightContent);
    timeline.appendChild(row);
  }
}

const root = document.querySelector<HTMLElement>("[data-live-match]");
if (root) {
  const matchId = root.dataset.matchId ?? "";
  const endpoint = root.dataset.liveEndpoint ?? "";
  const refreshSeconds = Math.max(
    5,
    Number(root.dataset.refreshSeconds ?? "12") || 12,
  );
  const scoreElement = root.querySelector<HTMLElement>("[data-live-score]");
  const statusElement = root.querySelector<HTMLElement>("[data-live-status]");
  const timelineElement = root.querySelector<HTMLElement>(
    "[data-live-timeline]",
  );
  const updatedElement = root.querySelector<HTMLElement>("[data-live-updated]");
  const announcementElement = root.querySelector<HTMLElement>(
    "[data-live-announcement]",
  );
  const homeTeamElement = root.querySelector<HTMLElement>(
    '[data-live-team="home"]',
  );
  const awayTeamElement = root.querySelector<HTMLElement>(
    '[data-live-team="away"]',
  );
  let lastVersion = root.dataset.liveVersion ?? "";
  let lastAnnouncedState = root.dataset.liveStateKey ?? "";
  let timer: number | undefined;
  const isTerminalStatus = (status: LiveSnapshot["status"]): boolean =>
    status === "completed" || status === "cancelled";
  const stopPolling = (): void => {
    if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };

  const announceChange = (snapshot: LiveSnapshot): void => {
    if (!announcementElement) {
      return;
    }
    const stateKey = [
      snapshot.status,
      snapshot.homeScore ?? "",
      snapshot.awayScore ?? "",
      snapshot.events
        .map((event) => `${event.id}:${event.minute}:${event.stoppageMinute}`)
        .join(","),
    ].join("|");
    if (stateKey === lastAnnouncedState) {
      return;
    }
    lastAnnouncedState = stateKey;
    const scoreText =
      snapshot.homeScore === null || snapshot.awayScore === null
        ? "no score"
        : `${snapshot.homeScore} to ${snapshot.awayScore}`;
    let message = `${statusLabels[snapshot.status] ?? snapshot.status}: ${snapshot.homeTeamName} ${scoreText}, ${snapshot.awayTeamName}.`;
    const latestEvent = snapshot.events[snapshot.events.length - 1];
    if (latestEvent) {
      const minute = `${latestEvent.minute}${latestEvent.stoppageMinute > 0 ? `+${latestEvent.stoppageMinute}` : ""}'`;
      const subject = latestEvent.playerName
        ? `${latestEvent.playerName}, ${latestEvent.teamName}`
        : latestEvent.teamName;
      message += ` Latest event: ${eventTypeLabels[latestEvent.eventType]} at ${minute} for ${subject}.`;
    }
    announcementElement.textContent = message;
  };

  const refresh = async () => {
    if (!endpoint) {
      return;
    }
    try {
      const separator = endpoint.includes("?") ? "&" : "?";
      const response = await fetch(
        `${endpoint}${separator}matchId=${encodeURIComponent(matchId)}`,
        {
          headers: { accept: "application/json" },
          cache: "no-store",
        },
      );
      if (!response.ok) {
        return;
      }
      const snapshot = (await response.json()) as LiveSnapshot;
      if (isTerminalStatus(snapshot.status)) {
        stopPolling();
      }
      const version = `${snapshot.status}|${snapshot.homeScore}|${snapshot.awayScore}|${snapshot.updatedAt}|${snapshot.homeCrestUrl ?? ""}|${snapshot.awayCrestUrl ?? ""}|${snapshot.events.map((event) => `${event.id}:${event.minute}:${event.stoppageMinute}`).join(",")}`;
      if (version === lastVersion) {
        return;
      }
      lastVersion = version;

      syncCrest(homeTeamElement, snapshot.homeCrestUrl);
      syncCrest(awayTeamElement, snapshot.awayCrestUrl);
      if (scoreElement) {
        scoreElement.textContent =
          snapshot.homeScore === null || snapshot.awayScore === null
            ? "–"
            : `${snapshot.homeScore}–${snapshot.awayScore}`;
      }
      root.dataset.liveStatus = snapshot.status;
      if (statusElement) {
        statusElement.textContent =
          statusLabels[snapshot.status] ?? snapshot.status;
        statusElement.classList.toggle(
          "badge-accent",
          snapshot.status === "live",
        );
      }
      if (timelineElement) {
        renderTimeline(
          timelineElement,
          buildEventTimeline(
            snapshot.events,
            snapshot.homeTeamId,
            snapshot.awayTeamId,
          ),
        );
      }
      if (updatedElement) {
        const isFinal = isTerminalStatus(snapshot.status);
        updatedElement.textContent = isFinal
          ? `Final · updated ${new Date(snapshot.updatedAt).toLocaleTimeString(
              [],
              {
                hour: "2-digit",
                minute: "2-digit",
              },
            )}`
          : `Updated ${new Date(snapshot.updatedAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })} · refreshes automatically every ${refreshSeconds} seconds`;
      }
      syncCards(root, snapshot);
      announceChange(snapshot);
    } catch {
      // Keep the current view; the next poll will retry.
    }
  };

  if (
    !isTerminalStatus(
      (root.dataset.liveStatus ?? "live") as LiveSnapshot["status"],
    )
  ) {
    timer = window.setInterval(refresh, refreshSeconds * 1000);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void refresh();
    }
  });
}
