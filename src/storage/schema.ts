import type { PluginStorageConfig } from "emdash";

export const PLUGIN_ID = "lower-league-manager";
export const PLUGIN_VERSION = "0.4.0";

export type CompetitionKind = "league" | "cup" | "friendly";

export type MatchStatus = "scheduled" | "completed" | "postponed" | "cancelled";

export type PlayerPosition = "GK" | "DF" | "MF" | "FW";

export type MatchEventType =
  "goal" | "penalty_scored" | "penalty_saved" | "yellow_card" | "red_card";

export interface SeasonDocument {
  id: number;
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  is_current: 0 | 1;
  points_win: number;
  points_draw: number;
  points_loss: number;
  /** JSON-encoded array of tiebreaker keys, matching the Lower League Manager model. */
  tiebreakers: string;
  created_at: string;
  updated_at: string;
}

export interface CompetitionDocument {
  id: number;
  season_id: number;
  name: string;
  slug: string;
  kind: CompetitionKind;
  description: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface VenueDocument {
  id: number;
  name: string;
  slug: string;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country: string | null;
  notes: string | null;
  /** Optional decimal latitude for the home-field map marker. */
  latitude?: number | null;
  /** Optional decimal longitude for the home-field map marker. */
  longitude?: number | null;
  created_at: string;
  updated_at: string;
}

export interface TeamDocument {
  id: number;
  name: string;
  slug: string;
  short_name: string | null;
  home_venue_id: number | null;
  notes: string | null;
  /** EmDash media library item for the team crest, when one has been selected. */
  crest_media_id: string | null;
  /** Public URL for the crest, typically produced by the EmDash media library. */
  crest_url: string | null;
  crest_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompetitionMembershipDocument {
  competition_id: number;
  team_id: number;
  created_at: string;
}

export interface PlayerDocument {
  id: number;
  first_name: string;
  last_name: string;
  display_name: string | null;
  slug: string;
  position: PlayerPosition | null;
  /** ISO 3166-1 alpha-2 code or UK home-nation code (GB-ENG, GB-SCT, GB-WLS, GB-NIR). */
  nationality?: string | null;
  /** Photo URL is only exposed publicly when photo_consent is 1. */
  photo_url: string | null;
  /** EmDash media library item for the player photo, when selected/uploaded. */
  photo_media_id?: string | null;
  photo_consent: 0 | 1;
  bio: string | null;
  is_active: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface SquadMemberDocument {
  season_id: number;
  team_id: number;
  player_id: number;
  /** Shirt number string preserving distinct values such as "0" and "00". */
  shirt_number: string | null;
  /**
   * Synthetic uniqueness key for assigned shirt numbers. It is null when no
   * number is assigned so multiple unnumbered squad members are allowed.
   */
  shirt_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface MatchDocument {
  id: number;
  competition_id: number;
  /** Denormalized from competitions so season fixtures can use one indexed query. */
  season_id: number;
  matchweek: number | null;
  home_team_id: number;
  away_team_id: number;
  venue_id: number | null;
  /** ISO-8601 local wall-clock date-time as entered by an admin. */
  kickoff_at: string;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerMatchStatDocument {
  match_id: number;
  player_id: number;
  team_id: number;
  started: 0 | 1;
  minutes_played: number;
  goals: number;
  assists: number;
  yellow_cards: number;
  red_cards: number;
  clean_sheet: 0 | 1;
  goals_conceded: number;
  created_at: string;
  updated_at: string;
}

export interface LiveMatchDocument {
  match_id: number;
  home_score: number;
  away_score: number;
  started_at: string;
  updated_at: string;
}

export interface MatchEventDocument {
  id: number;
  match_id: number;
  team_id: number;
  player_id: number | null;
  related_player_id: number | null;
  event_type: MatchEventType;
  minute: number;
  stoppage_minute: number;
  /** Optional detail such as "second_yellow" for an automatic red card. */
  reason?: string | null;
  /** Optional link to the triggering event (second yellow -> red card). */
  related_event_id?: number | null;
  created_at: string;
}

/**
 * EmDash plugin storage declarations. Unique indexes enforce the database
 * constraints that EmDash storage can represent; partial rules such as a
 * single current season remain the responsibility of mutation code.
 */
export const STORAGE_COLLECTIONS = {
  seasons: {
    indexes: ["is_current", "start_date", ["is_current", "start_date"]],
    uniqueIndexes: ["slug"],
  },
  competitions: {
    indexes: ["season_id", ["season_id", "display_order"], "kind"],
    uniqueIndexes: [
      ["season_id", "slug"],
      ["season_id", "name"],
    ],
  },
  competition_memberships: {
    indexes: ["team_id"],
    uniqueIndexes: [["competition_id", "team_id"]],
  },
  venues: {
    indexes: ["name"],
    uniqueIndexes: ["slug"],
  },
  teams: {
    indexes: ["name", "home_venue_id"],
    uniqueIndexes: ["slug"],
  },
  players: {
    indexes: [
      "is_active",
      ["is_active", "last_name", "first_name"],
      "last_name",
      "position",
    ],
    uniqueIndexes: ["slug"],
  },
  squad_members: {
    indexes: ["season_id", "team_id", "player_id", ["season_id", "team_id"]],
    uniqueIndexes: [["season_id", "team_id", "player_id"], "shirt_key"],
  },
  matches: {
    indexes: [
      ["competition_id", "kickoff_at"],
      ["season_id", "kickoff_at"],
      ["home_team_id", "kickoff_at"],
      ["away_team_id", "kickoff_at"],
      ["status", "kickoff_at"],
      "kickoff_at",
    ],
  },
  player_match_stats: {
    indexes: [
      ["match_id", "team_id"],
      "player_id",
      "team_id",
      ["player_id", "match_id"],
    ],
    uniqueIndexes: [["match_id", "player_id"]],
  },
  live_matches: {
    indexes: ["started_at", "updated_at"],
    uniqueIndexes: ["match_id"],
  },
  match_events: {
    indexes: [["match_id", "minute", "id"], "team_id"],
    uniqueIndexes: ["id"],
  },
} satisfies PluginStorageConfig;

export type StorageCollectionName = keyof typeof STORAGE_COLLECTIONS;
