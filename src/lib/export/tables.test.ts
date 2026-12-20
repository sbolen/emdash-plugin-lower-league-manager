import { describe, expect, it } from "vitest";
import type {
  PlayerStatsViewRow,
  PublicMatch,
  StandingsTeamRow,
} from "../public-data";
import {
  fixturesToCsv,
  playerStatsToCsv,
  playersToCsv,
  rostersToCsv,
  standingsToCsv,
  teamsToCsv,
  venuesToCsv,
} from "./tables";

const standingsRow: StandingsTeamRow = {
  teamId: 1,
  teamName: "Riverside Athletic",
  teamSlug: "riverside-athletic",
  teamShortName: "RIV",
  position: 1,
  played: 3,
  won: 2,
  drawn: 1,
  lost: 0,
  goalsFor: 6,
  goalsAgainst: 2,
  goalDifference: 4,
  points: 7,
  cleanSheets: 1,
  form: ["W", "D", "W"],
};

const match: PublicMatch = {
  id: 1,
  competitionId: 1,
  competitionName: "4th Division",
  competitionSlug: "4th-division",
  matchweek: 1,
  homeTeamId: 1,
  awayTeamId: 2,
  homeScore: 2,
  awayScore: 0,
  status: "completed",
  kickoffAt: "2026-09-12T18:00:00",
  venueName: "Riverside Park",
  homeTeamName: "Riverside Athletic",
  homeTeamSlug: "riverside-athletic",
  awayTeamName: "Harbor City",
  awayTeamSlug: "harbor-city",
  live: null,
};

const playerRow: PlayerStatsViewRow = {
  playerId: 3,
  teamId: 1,
  appearances: 2,
  starts: 2,
  minutesPlayed: 180,
  goals: 2,
  assists: 1,
  yellowCards: 1,
  redCards: 0,
  cleanSheets: 0,
  goalsConceded: 0,
  playerName: "Sam Rivera",
  playerSlug: "sam-rivera",
  position: "MF",
  teamName: "Riverside Athletic",
  teamSlug: "riverside-athletic",
};

describe("CSV table builders", () => {
  it("exports standings with BOM, headers, numeric goals, and form", () => {
    const csv = standingsToCsv([standingsRow]);
    const [header, row] = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(header).toBe(
      "Position,Team,Played,Won,Drawn,Lost,Goals For,Goals Against,Goal Difference,Points,Clean Sheets,Form",
    );
    expect(row).toBe("1,Riverside Athletic,3,2,1,0,6,2,4,7,1,W D W");
  });

  it("exports fixtures with blank scores for scheduled matches", () => {
    const scheduled: PublicMatch = {
      ...match,
      id: 2,
      status: "scheduled",
      homeScore: null,
      awayScore: null,
      matchweek: null,
      venueName: null,
    };
    const lines = fixturesToCsv([match, scheduled])
      .replace(/^\uFEFF/, "")
      .split("\r\n");
    expect(lines[0]).toBe(
      "Match ID,Competition,Matchweek,Kickoff,Status,Home Team,Away Team,Home Score,Away Score,Venue",
    );
    expect(lines[1]).toBe(
      "1,4th Division,1,2026-09-12T18:00:00,completed,Riverside Athletic,Harbor City,2,0,Riverside Park",
    );
    expect(lines[2]).toBe(
      "2,4th Division,,2026-09-12T18:00:00,scheduled,Riverside Athletic,Harbor City,,,",
    );

    const live: PublicMatch = {
      ...match,
      status: "scheduled",
      homeScore: null,
      awayScore: null,
      live: {
        homeScore: 1,
        awayScore: 0,
        startedAt: "2026-09-12T18:00:00.000Z",
      },
    };
    const liveLine = fixturesToCsv([live])
      .replace(/^\uFEFF/, "")
      .split("\r\n")[1];
    expect(liveLine).toBe(
      "1,4th Division,1,2026-09-12T18:00:00,live,Riverside Athletic,Harbor City,1,0,Riverside Park",
    );
  });

  it("exports player season stats", () => {
    const lines = playerStatsToCsv([playerRow])
      .replace(/^\uFEFF/, "")
      .split("\r\n");
    expect(lines[0]).toBe(
      "Player,Team,Position,Appearances,Starts,Minutes Played,Goals,Assists,Yellow Cards,Red Cards,Clean Sheets,Goals Conceded",
    );
    expect(lines[1]).toBe(
      "Sam Rivera,Riverside Athletic,MF,2,2,180,2,1,1,0,0,0",
    );
  });

  it("exports admin reference and roster data", () => {
    const rosterLines = rostersToCsv([
      {
        seasonName: "2026 Fall",
        teamName: "Riverside Athletic",
        shirtNumber: "8",
        playerName: "Sam Rivera",
        position: "MF",
        active: true,
        playerSlug: "sam-rivera",
      },
      {
        seasonName: "2026 Fall",
        teamName: "Riverside Athletic",
        shirtNumber: "0",
        playerName: "Alex Kim",
        position: "GK",
        active: true,
        playerSlug: "alex-kim",
      },
      {
        seasonName: "2026 Fall",
        teamName: "Riverside Athletic",
        shirtNumber: "00",
        playerName: "Casey Morgan",
        position: "DF",
        active: true,
        playerSlug: "casey-morgan",
      },
    ]).split("\r\n");
    expect(rosterLines[0]).toContain(
      "Season,Team,Shirt Number,Player,Position,Active,Player Slug",
    );
    expect(rosterLines[1]).toContain(
      "2026 Fall,Riverside Athletic,8,Sam Rivera,MF,Yes,sam-rivera",
    );
    expect(rosterLines[2]).toContain(
      "2026 Fall,Riverside Athletic,0,Alex Kim,GK,Yes,alex-kim",
    );
    expect(rosterLines[3]).toContain(
      "2026 Fall,Riverside Athletic,00,Casey Morgan,DF,Yes,casey-morgan",
    );

    const players = playersToCsv([
      {
        firstName: "Sam",
        lastName: "Rivera",
        displayName: "Sam Rivera",
        slug: "sam-rivera",
        position: "MF",
        active: true,
        photoUrl: null,
        photoConsent: false,
        bio: "Homegrown midfielder, set-piece taker",
      },
    ]);
    expect(players).toContain('"Homegrown midfielder, set-piece taker"');
    expect(players).toContain("No");

    expect(
      teamsToCsv([
        {
          name: "Riverside Athletic",
          slug: "riverside-athletic",
          shortName: "RIV",
          homeVenueName: "Riverside Park",
          notes: null,
        },
      ]),
    ).toContain("Riverside Athletic,riverside-athletic,RIV,Riverside Park,");

    expect(
      venuesToCsv([
        {
          name: "Riverside Park",
          slug: "riverside-park",
          addressLine1: null,
          addressLine2: null,
          city: "Springfield",
          region: "IL",
          postalCode: null,
          country: null,
          notes: "Parking behind the clubhouse",
          latitude: 39.7817,
          longitude: -89.6501,
        },
      ]),
    ).toContain(
      "Riverside Park,riverside-park,,,Springfield,IL,,,Parking behind the clubhouse,39.7817,-89.6501",
    );
  });
});
