import type { StorageCollection } from "emdash";
import type { LeagueStorage } from "./league-storage";
import { getLeagueStorage } from "./league-storage";
import { PLUGIN_ID, STORAGE_COLLECTIONS } from "./schema";

/**
 * Create a typed storage facade backed by EmDash's PluginStorageRepository.
 * Used by theme-side server loaders, which run inside an Astro request where
 * EmDash's runtime database helper is available.
 *
 * This module is intentionally not imported by the plugin entrypoint
 * (`src/index.ts`), so Astro config evaluation never loads `emdash/runtime`.
 */
export async function createEmDashLeagueStorage(): Promise<LeagueStorage> {
  const [{ getDb }, { PluginStorageRepository }] = await Promise.all([
    import("emdash/runtime"),
    import("emdash"),
  ]);
  const db = await getDb();
  const accessors: Record<string, StorageCollection> = {};
  for (const [name, rawDeclaration] of Object.entries(STORAGE_COLLECTIONS)) {
    const declaration = rawDeclaration as {
      indexes: Array<string | string[]>;
      uniqueIndexes?: Array<string | string[]>;
    };
    const indexes = [
      ...declaration.indexes,
      ...(declaration.uniqueIndexes ?? []),
    ];
    accessors[name] = new PluginStorageRepository(db, PLUGIN_ID, name, indexes);
  }
  return getLeagueStorage(accessors);
}
