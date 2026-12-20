import type {
  PlayerStatsViewRow,
  PublicMatch,
  StandingsTeamRow,
} from "../public-data";
import { formatShirtNumber } from "../validation";
import { buildCsv } from "./csv";

const csvOptions = { bom: true };

export function standingsToCsv(rows: StandingsTeamRow[]): string {
  return buildCsv(
    rows,
    [
      { header: "Position", value: (row) => row.position },
      { header: "Team", value: (row) => row.teamName },
      { header: "Played", value: (row) => row.played },
      { header: "Won", value: (row) => row.won },
      { header: "Drawn", value: (row) => row.drawn },
      { header: "Lost", value: (row) => row.lost },
      { header: "Goals For", value: (row) => row.goalsFor },
      { header: "Goals Against", value: (row) => row.goalsAgainst },
      { header: "Goal Difference", value: (row) => row.goalDifference },
      { header: "Points", value: (row) => row.points },
      { header: "Clean Sheets", value: (row) => row.cleanSheets },
      { header: "Form", value: (row) => row.form.join(" ") },
    ],
    csvOptions,
  );
}

export function teamStatsToCsv(rows: StandingsTeamRow[]): string {
  return standingsToCsv(rows);
}

export function fixturesToCsv(matches: PublicMatch[]): string {
  return buildCsv(
    matches,
    [
      { header: "Match ID", value: (match) => match.id },
      { header: "Competition", value: (match) => match.competitionName },
      { header: "Matchweek", value: (match) => match.matchweek },
      { header: "Kickoff", value: (match) => match.kickoffAt },
      {
        header: "Status",
        value: (match) => (match.live ? "live" : match.status),
      },
      { header: "Home Team", value: (match) => match.homeTeamName },
      { header: "Away Team", value: (match) => match.awayTeamName },
      {
        header: "Home Score",
        value: (match) => match.live?.homeScore ?? match.homeScore,
      },
      {
        header: "Away Score",
        value: (match) => match.live?.awayScore ?? match.awayScore,
      },
      { header: "Venue", value: (match) => match.venueName },
    ],
    csvOptions,
  );
}

export function playerStatsToCsv(rows: PlayerStatsViewRow[]): string {
  return buildCsv(
    rows,
    [
      { header: "Player", value: (row) => row.playerName },
      { header: "Team", value: (row) => row.teamName },
      { header: "Position", value: (row) => row.position },
      { header: "Appearances", value: (row) => row.appearances },
      { header: "Starts", value: (row) => row.starts },
      { header: "Minutes Played", value: (row) => row.minutesPlayed },
      { header: "Goals", value: (row) => row.goals },
      { header: "Assists", value: (row) => row.assists },
      { header: "Yellow Cards", value: (row) => row.yellowCards },
      { header: "Red Cards", value: (row) => row.redCards },
      { header: "Clean Sheets", value: (row) => row.cleanSheets },
      { header: "Goals Conceded", value: (row) => row.goalsConceded },
    ],
    csvOptions,
  );
}

export interface RosterExportRow {
  seasonName: string;
  teamName: string;
  shirtNumber: string | null;
  playerName: string;
  position: string | null;
  active: boolean;
  playerSlug: string;
}

export function rostersToCsv(rows: RosterExportRow[]): string {
  return buildCsv(
    rows,
    [
      { header: "Season", value: (row) => row.seasonName },
      { header: "Team", value: (row) => row.teamName },
      {
        header: "Shirt Number",
        value: (row) => formatShirtNumber(row.shirtNumber, ""),
      },
      { header: "Player", value: (row) => row.playerName },
      { header: "Position", value: (row) => row.position },
      { header: "Active", value: (row) => (row.active ? "Yes" : "No") },
      { header: "Player Slug", value: (row) => row.playerSlug },
    ],
    csvOptions,
  );
}

export interface PlayerExportRow {
  firstName: string;
  lastName: string;
  displayName: string | null;
  slug: string;
  position: string | null;
  active: boolean;
  photoUrl: string | null;
  photoConsent: boolean;
  bio: string | null;
}

export function playersToCsv(rows: PlayerExportRow[]): string {
  return buildCsv(
    rows,
    [
      { header: "First Name", value: (row) => row.firstName },
      { header: "Last Name", value: (row) => row.lastName },
      { header: "Display Name", value: (row) => row.displayName },
      { header: "Slug", value: (row) => row.slug },
      { header: "Position", value: (row) => row.position },
      { header: "Active", value: (row) => (row.active ? "Yes" : "No") },
      { header: "Photo URL", value: (row) => row.photoUrl },
      {
        header: "Photo Consent",
        value: (row) => (row.photoConsent ? "Yes" : "No"),
      },
      { header: "Bio", value: (row) => row.bio },
    ],
    csvOptions,
  );
}

export interface TeamExportRow {
  name: string;
  slug: string;
  shortName: string | null;
  homeVenueName: string | null;
  notes: string | null;
}

export function teamsToCsv(rows: TeamExportRow[]): string {
  return buildCsv(
    rows,
    [
      { header: "Name", value: (row) => row.name },
      { header: "Slug", value: (row) => row.slug },
      { header: "Short Name", value: (row) => row.shortName },
      { header: "Home Venue", value: (row) => row.homeVenueName },
      { header: "Notes", value: (row) => row.notes },
    ],
    csvOptions,
  );
}

export interface VenueExportRow {
  name: string;
  slug: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
}

export function venuesToCsv(rows: VenueExportRow[]): string {
  return buildCsv(
    rows,
    [
      { header: "Name", value: (row) => row.name },
      { header: "Slug", value: (row) => row.slug },
      { header: "Address Line 1", value: (row) => row.addressLine1 },
      { header: "Address Line 2", value: (row) => row.addressLine2 },
      { header: "City", value: (row) => row.city },
      { header: "Region", value: (row) => row.region },
      { header: "Postal Code", value: (row) => row.postalCode },
      { header: "Country", value: (row) => row.country },
      { header: "Notes", value: (row) => row.notes },
      { header: "Latitude", value: (row) => row.latitude },
      { header: "Longitude", value: (row) => row.longitude },
    ],
    csvOptions,
  );
}
