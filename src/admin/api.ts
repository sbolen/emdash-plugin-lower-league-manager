import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import type {
  CompetitionDocument,
  MatchDocument,
  PlayerDocument,
  PlayerMatchStatDocument,
  SeasonDocument,
  SquadMemberDocument,
  TeamDocument,
  VenueDocument,
} from "../storage/schema";
import type { CompetitionWithTeams } from "../mutations/competitions";
import type { MigrationReport } from "../importer/types";

const BASE = "/_emdash/api/plugins/lower-league-manager/admin";

interface AdminErrorEnvelope {
  ok: false;
  error: {
    code: string;
    message: string;
    errors?: string[];
  };
}

function isAdminErrorEnvelope(value: unknown): value is AdminErrorEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok?: unknown }).ok === false &&
    "error" in value
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${BASE}/${path}`, init);
  const payload = await parseApiResponse<T | AdminErrorEnvelope>(
    response,
    "The request could not be completed.",
  );
  if (isAdminErrorEnvelope(payload)) {
    throw new Error(payload.error.message);
  }
  return payload;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface MatchesListResponse {
  matches: MatchDocument[];
  live_match_ids: number[];
}

export const adminApi = {
  seasons: {
    list: () => request<{ seasons: SeasonDocument[] }>("seasons/list"),
    create: (input: unknown) =>
      post<{ season: SeasonDocument }>("seasons/create", input),
    update: (input: unknown) =>
      post<{ season: SeasonDocument }>("seasons/update", input),
    delete: (id: number) => post<{ id: number }>("seasons/delete", { id }),
  },
  competitions: {
    list: () =>
      request<{ competitions: CompetitionWithTeams[] }>("competitions/list"),
    create: (input: unknown) =>
      post<{ competition: CompetitionWithTeams }>("competitions/create", input),
    update: (input: unknown) =>
      post<{ competition: CompetitionWithTeams }>("competitions/update", input),
    delete: (id: number) => post<{ id: number }>("competitions/delete", { id }),
  },
  venues: {
    list: () => request<{ venues: VenueDocument[] }>("venues/list"),
    create: (input: unknown) =>
      post<{ venue: VenueDocument }>("venues/create", input),
    update: (input: unknown) =>
      post<{ venue: VenueDocument }>("venues/update", input),
    delete: (id: number) => post<{ id: number }>("venues/delete", { id }),
  },
  teams: {
    list: () => request<{ teams: TeamDocument[] }>("teams/list"),
    create: (input: unknown) =>
      post<{ team: TeamDocument }>("teams/create", input),
    update: (input: unknown) =>
      post<{ team: TeamDocument }>("teams/update", input),
    delete: (id: number) => post<{ id: number }>("teams/delete", { id }),
  },
  matches: {
    list: () => request<MatchesListResponse>("matches/list"),
    create: (input: unknown) =>
      post<{ match: MatchDocument }>("matches/create", input),
    update: (input: unknown) =>
      post<{ match: MatchDocument }>("matches/update", input),
    delete: (id: number) => post<{ id: number }>("matches/delete", { id }),
  },
  players: {
    list: () => request<{ players: PlayerDocument[] }>("players/list"),
    create: (input: unknown) =>
      post<{ player: PlayerDocument }>("players/create", input),
    update: (input: unknown) =>
      post<{ player: PlayerDocument }>("players/update", input),
    delete: (id: number) => post<{ id: number }>("players/delete", { id }),
  },
  rosters: {
    list: () => request<{ entries: SquadMemberDocument[] }>("rosters/list"),
    create: (input: unknown) =>
      post<{ entry: SquadMemberDocument }>("rosters/create", input),
    update: (input: unknown) =>
      post<{ entry: SquadMemberDocument }>("rosters/update", input),
    delete: (input: unknown) => post<{ id: string }>("rosters/delete", input),
  },
  media: {
    list: () =>
      request<{
        media: Array<{
          id: string;
          filename: string;
          url: string;
          mimeType: string;
        }>;
      }>("media/list"),
    upload: async (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      const response = await apiFetch(`${BASE}/media/upload`, {
        method: "POST",
        body: form,
      });
      const payload = await parseApiResponse<
        | {
            media: {
              id: string;
              filename: string;
              url: string;
              mimeType: string;
            };
          }
        | AdminErrorEnvelope
      >(response, "The image upload failed.");
      if (isAdminErrorEnvelope(payload)) {
        throw new Error(payload.error.message);
      }
      return payload;
    },
  },
  import: {
    run: async (files: File[], dryRun: boolean) => {
      const form = new FormData();
      form.append("dry_run", dryRun ? "true" : "false");
      for (const file of files) {
        form.append("files", file, file.name);
      }
      const response = await apiFetch(`${BASE}/import/run`, {
        method: "POST",
        body: form,
      });
      const payload = await parseApiResponse<
        { report: MigrationReport; formatted: string } | AdminErrorEnvelope
      >(response, "The import could not be completed.");
      if (isAdminErrorEnvelope(payload)) {
        throw new Error(payload.error.message);
      }
      return payload;
    },
  },
  branding: {
    get: () =>
      request<{
        branding: {
          leagueCrestUrl: string | null;
          leagueCrestMediaId: string | null;
        };
      }>("branding/get"),
    update: (input: {
      leagueCrestUrl: string | null;
      leagueCrestMediaId: string | null;
    }) =>
      post<{
        branding: {
          leagueCrestUrl: string | null;
          leagueCrestMediaId: string | null;
        };
      }>("branding/update", input),
  },
  live: {
    state: (matchId: number) =>
      post<{ snapshot: import("../lib/public-data").LiveMatchSnapshot }>(
        "live/state",
        {
          match_id: matchId,
        },
      ),
    start: (matchId: number) =>
      post<{ live: unknown }>("live/start", { match_id: matchId }),
    event: (input: unknown) => post<{ event: unknown }>("live/event", input),
    undo: (matchId: number, eventId: number) =>
      post<{ id: number }>("live/undo", {
        match_id: matchId,
        event_id: eventId,
      }),
    finish: (matchId: number) =>
      post<{ match: unknown }>("live/finish", { match_id: matchId }),
    cancel: (matchId: number) =>
      post<{ id: number }>("live/cancel", { match_id: matchId }),
  },
  boxScores: {
    list: () =>
      request<{ scores: PlayerMatchStatDocument[] }>("box-scores/list"),
    create: (input: unknown) =>
      post<{ score: PlayerMatchStatDocument }>("box-scores/create", input),
    update: (input: unknown) =>
      post<{ score: PlayerMatchStatDocument }>("box-scores/update", input),
    delete: (input: unknown) =>
      post<{ id: string }>("box-scores/delete", input),
  },
};

export async function downloadAdminCsv(dataset: string): Promise<Blob> {
  const response = await apiFetch(`${BASE}/export/${dataset}`);
  if (!response.ok) {
    throw new Error("Export failed.");
  }
  return response.blob();
}

export type { CompetitionWithTeams };
export type AdminCompetition = CompetitionWithTeams &
  Partial<CompetitionDocument>;
