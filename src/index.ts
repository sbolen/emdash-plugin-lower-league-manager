import {
  definePlugin,
  type PluginDescriptor,
  type ResolvedPlugin,
} from "emdash";
import { adminRoutes } from "./routes/admin-routes";
import { exportRoutes } from "./routes/export-routes";
import { publicRoutes } from "./routes/public-routes";
import { SETTINGS_SCHEMA } from "./settings";
import {
  PLUGIN_ID,
  PLUGIN_VERSION,
  STORAGE_COLLECTIONS,
} from "./storage/schema";

export interface LowerLeagueManagerPluginOptions {
  /** Reserved for future plugin options. */
  [key: string]: never;
}

/**
 * Descriptor factory registered in the host site's `astro.config.mjs`:
 *
 * ```ts
 * import emdash from "emdash/astro";
 * import { lowerLeagueManagerPlugin } from "emdash-plugin-lower-league-manager";
 *
 * emdash({
 *   plugins: [lowerLeagueManagerPlugin()],
 * });
 * ```
 */
export function lowerLeagueManagerPlugin(
  options: LowerLeagueManagerPluginOptions = {},
): PluginDescriptor<LowerLeagueManagerPluginOptions> {
  return {
    id: PLUGIN_ID,
    version: PLUGIN_VERSION,
    format: "native",
    entrypoint: "emdash-plugin-lower-league-manager",
    adminEntry: "emdash-plugin-lower-league-manager/admin",
    options,
  };
}

export function createPlugin(
  _options: LowerLeagueManagerPluginOptions = {},
): ResolvedPlugin<typeof STORAGE_COLLECTIONS> {
  return definePlugin({
    id: PLUGIN_ID,
    version: PLUGIN_VERSION,
    capabilities: ["media:read"],
    allowedHosts: [],
    storage: STORAGE_COLLECTIONS,
    routes: { ...publicRoutes, ...adminRoutes, ...exportRoutes },
    admin: {
      entry: "emdash-plugin-lower-league-manager/admin",
      pages: [
        { path: "/seasons", label: "Seasons", icon: "calendar" },
        { path: "/competitions", label: "Competitions", icon: "trophy" },
        { path: "/venues", label: "Venues", icon: "map-pin" },
        { path: "/teams", label: "Teams", icon: "shield" },
        { path: "/players", label: "Players", icon: "users" },
        { path: "/rosters", label: "Rosters", icon: "list-checks" },
        { path: "/fixtures", label: "Fixtures", icon: "soccer-ball" },
        { path: "/box-scores", label: "Box Scores", icon: "clipboard-text" },
        { path: "/live", label: "Live Console", icon: "broadcast" },
        { path: "/export", label: "Export", icon: "download-simple" },
      ],
      settingsSchema: SETTINGS_SCHEMA,
    },
  });
}

export default createPlugin;

export { PLUGIN_ID, PLUGIN_VERSION } from "./storage/schema";
export { STORAGE_COLLECTIONS } from "./storage/schema";
export type * from "./storage/schema";
