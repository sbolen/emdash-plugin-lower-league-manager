import type { PublicMatch, PublicSeason } from "../public-data";
import { getMatchStatusLabel } from "../public-data";

function escapeIcsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
}

function foldIcsLine(line: string): string {
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > 74) {
    chunks.push(remaining.slice(0, 74));
    remaining = ` ${remaining.slice(74)}`;
  }
  chunks.push(remaining);
  return chunks.join("\r\n");
}

function toIcsLocalDateTime(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(
    value,
  );
  if (!match) {
    return null;
  }
  return `${match[1]}${match[2]}${match[3]}T${match[4]}${match[5]}${match[6] ?? "00"}`;
}

function toIcsTimestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function buildEvent(match: PublicMatch, dtstamp: string): string[] | null {
  const start = toIcsLocalDateTime(match.kickoffAt);
  if (!start) {
    return null;
  }
  const completed =
    match.status === "completed" &&
    match.homeScore !== null &&
    match.awayScore !== null;
  const summary = completed
    ? `${match.homeTeamName} ${match.homeScore}-${match.awayScore} ${match.awayTeamName}`
    : `${match.homeTeamName} vs ${match.awayTeamName}`;
  const descriptionParts = [
    match.competitionName,
    match.matchweek ? `Matchweek ${match.matchweek}` : null,
    getMatchStatusLabel(match),
    match.venueName,
  ].filter((part): part is string => Boolean(part));
  const description = descriptionParts.join(" · ");

  return [
    "BEGIN:VEVENT",
    `UID:match-${match.id}@lower-league-manager`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${start}`,
    "DURATION:PT2H",
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(match.venueName ?? "")}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "END:VEVENT",
  ];
}

/**
 * Build an iCalendar feed for a season's fixtures, using the stored local
 * wall-clock kickoff times as floating calendar times.
 */
export function buildFixturesIcs(
  season: Pick<PublicSeason, "name">,
  matches: PublicMatch[],
  now = new Date(),
): string {
  const dtstamp = toIcsTimestamp(now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lower League Manager//Fixture Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(`${season.name} fixtures`)}`,
  ];
  for (const match of matches) {
    const event = buildEvent(match, dtstamp);
    if (event) {
      lines.push(...event);
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}
