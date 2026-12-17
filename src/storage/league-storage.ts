import type { StorageCollection } from "emdash";
import type {
  CompetitionDocument,
  CompetitionMembershipDocument,
  LiveMatchDocument,
  MatchDocument,
  MatchEventDocument,
  PlayerDocument,
  PlayerMatchStatDocument,
  SeasonDocument,
  SquadMemberDocument,
  TeamDocument,
  VenueDocument,
} from "./schema";
import { STORAGE_COLLECTIONS } from "./schema";

export type QueryOptions = NonNullable<
  Parameters<StorageCollection<unknown>["query"]>[0]
>;
export type StorageWhereClause = NonNullable<QueryOptions["where"]>;

/**
 * Typed view of the plugin's EmDash storage collections. Both plugin route
 * handlers (via ctx.storage) and theme-side server loaders (via
 * PluginStorageRepository) provide this shape.
 */
export interface LeagueStorage {
  seasons: StorageCollection<SeasonDocument>;
  competitions: StorageCollection<CompetitionDocument>;
  competition_memberships: StorageCollection<CompetitionMembershipDocument>;
  venues: StorageCollection<VenueDocument>;
  teams: StorageCollection<TeamDocument>;
  players: StorageCollection<PlayerDocument>;
  squad_members: StorageCollection<SquadMemberDocument>;
  matches: StorageCollection<MatchDocument>;
  player_match_stats: StorageCollection<PlayerMatchStatDocument>;
  live_matches: StorageCollection<LiveMatchDocument>;
  match_events: StorageCollection<MatchEventDocument>;
}

export function getLeagueStorage(
  accessors: Record<string, StorageCollection>,
): LeagueStorage {
  const storage: Record<string, StorageCollection> = {};
  for (const name of Object.keys(STORAGE_COLLECTIONS)) {
    const accessor = accessors[name];
    if (!accessor) {
      throw new Error(`Plugin storage collection "${name}" was not provided.`);
    }
    storage[name] = accessor;
  }
  return storage as unknown as LeagueStorage;
}

/**
 * Drain every page of a collection query. EmDash limits each page to 100
 * items, so callers that need a complete dataset for stats must page through
 * all cursors.
 */
export async function collectAll<T>(
  collection: StorageCollection<T>,
  options: Omit<QueryOptions, "cursor"> = {},
): Promise<Array<{ id: string; data: T }>> {
  const items: Array<{ id: string; data: T }> = [];
  let cursor: string | undefined;
  do {
    const page = await collection.query({
      ...options,
      limit: Math.min(options.limit ?? 100, 100),
      cursor,
    });
    items.push(...page.items);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return items;
}

export async function getAll<T>(
  collection: StorageCollection<T>,
  options: Omit<QueryOptions, "cursor"> = {},
): Promise<T[]> {
  return (await collectAll(collection, options)).map((item) => item.data);
}

export async function findByField<T>(
  collection: StorageCollection<T>,
  field: string,
  value: unknown,
): Promise<{ id: string; data: T } | null> {
  const result = await collection.query({
    where: { [field]: value } as StorageWhereClause,
    limit: 1,
  });
  return result.items[0] ?? null;
}

export async function getById<T>(
  collection: StorageCollection<T>,
  id: number | string,
): Promise<T | null> {
  return collection.get(String(id));
}
