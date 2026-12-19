import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import type { Plugin as VitePlugin } from "vite";
import { PLUGIN_PUBLIC_API_BASE } from "./lib/legacy-routes";
import { DEFAULT_PATHS, type PublicPaths } from "./lib/paths";

export const THEME_VIRTUAL_CONFIG_ID =
  "virtual:lower-league-manager-theme/config";

export interface LegacyRouteOptions {
  /** Base path for the legacy `/api/public/*` wrapper. */
  apiBase?: string;
  /** Path for the legacy fixture calendar feed. */
  fixturesIcs?: string;
  /** Base path for legacy `/crests/<id>` redirects. */
  crestBase?: string;
}

export interface LowerLeagueManagerThemeOptions {
  /**
   * Mount the starter pages under a path prefix, for example "/league".
   * Defaults to the site root ("/table", "/fixtures", ...).
   */
  base?: string;
  /** Title shown in the packaged starter layout header. */
  title?: string;
  /** Inject the packaged starter HTML pages. Defaults to true. */
  starterTheme?: boolean;
  /** Inject legacy URL wrappers/redirects. Defaults to true. */
  legacyRoutes?: boolean;
  /** Override legacy wrapper paths if they collide with existing routes. */
  legacy?: LegacyRouteOptions;
  /** Override the plugin public API base used by redirects. */
  pluginApiBase?: string;
}

export interface ResolvedLegacyRoutePaths {
  apiBase: string;
  fixturesIcs: string;
  crestBase: string;
}

export interface ResolvedLowerLeagueManagerThemeOptions {
  base: string;
  title: string;
  starterTheme: boolean;
  legacyRoutes: boolean;
  pluginApiBase: string;
  paths: PublicPaths;
  legacyPaths: ResolvedLegacyRoutePaths;
}

export interface ThemeRouteDefinition {
  pattern: string;
  /** File path relative to the packaged `theme` directory. */
  file: string;
  kind: "page" | "endpoint";
}

export interface ThemeVirtualConfig {
  base: string;
  title: string;
  paths: PublicPaths;
  pluginApiBase: string;
  legacyPaths: ResolvedLegacyRoutePaths | null;
}

function normalizeBase(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed || trimmed === "/") {
    return "";
  }
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/, "");
}

function normalizeRoutePath(
  value: string | undefined,
  fallback: string,
  label: string,
): string {
  const raw = (value ?? fallback).trim();
  if (!raw) {
    return fallback;
  }
  let normalized = raw.startsWith("/") ? raw : `/${raw}`;
  normalized = normalized.replace(/\/+$/, "");
  if (!normalized) {
    throw new Error(`${label} cannot be the site root.`);
  }
  return normalized;
}

export function resolveLowerLeagueManagerThemeOptions(
  options: LowerLeagueManagerThemeOptions = {},
): ResolvedLowerLeagueManagerThemeOptions {
  const base = normalizeBase(options.base);
  const pluginApiBase = normalizeRoutePath(
    options.pluginApiBase,
    PLUGIN_PUBLIC_API_BASE,
    "pluginApiBase",
  );
  const legacyPaths: ResolvedLegacyRoutePaths = {
    apiBase: normalizeRoutePath(
      options.legacy?.apiBase,
      "/api/public",
      "legacy.apiBase",
    ),
    fixturesIcs: normalizeRoutePath(
      options.legacy?.fixturesIcs,
      "/fixtures.ics",
      "legacy.fixturesIcs",
    ),
    crestBase: normalizeRoutePath(
      options.legacy?.crestBase,
      "/crests",
      "legacy.crestBase",
    ),
  };
  const starterTheme = options.starterTheme !== false;
  const legacyRoutes = options.legacyRoutes !== false;
  const withBase = (segment: string) => `${base}/${segment}`;

  return {
    base,
    title: options.title?.trim() || "League",
    starterTheme,
    legacyRoutes,
    pluginApiBase,
    legacyPaths,
    paths: {
      ...DEFAULT_PATHS,
      table: withBase("table"),
      fixtures: withBase("fixtures"),
      fixturesIcs: legacyRoutes
        ? legacyPaths.fixturesIcs
        : `${pluginApiBase}/ics/fixtures`,
      teams: withBase("teams"),
      players: withBase("players"),
      playerStats: withBase("player-stats"),
      teamStats: withBase("team-stats"),
      live: withBase("live"),
      apiBase: pluginApiBase,
    },
  };
}

export function getStarterThemeRoutes(
  options: ResolvedLowerLeagueManagerThemeOptions,
): ThemeRouteDefinition[] {
  const prefix = options.base;
  return [
    { pattern: `${prefix}/table`, file: "pages/table.astro", kind: "page" },
    {
      pattern: `${prefix}/fixtures`,
      file: "pages/fixtures.astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/teams`,
      file: "pages/teams/index.astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/teams/[slug]`,
      file: "pages/teams/[slug].astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/players`,
      file: "pages/players/index.astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/players/[slug]`,
      file: "pages/players/[slug].astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/player-stats`,
      file: "pages/player-stats.astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/team-stats`,
      file: "pages/team-stats.astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/live`,
      file: "pages/live/index.astro",
      kind: "page",
    },
    {
      pattern: `${prefix}/live/[id]`,
      file: "pages/live/[id].astro",
      kind: "page",
    },
  ];
}

export function getLegacyRouteDefinitions(
  options: ResolvedLowerLeagueManagerThemeOptions,
): ThemeRouteDefinition[] {
  return [
    {
      pattern: `${options.legacyPaths.apiBase}/[...path]`,
      file: "legacy/api-public.ts",
      kind: "endpoint",
    },
    {
      pattern: options.legacyPaths.fixturesIcs,
      file: "legacy/fixtures-ics.ts",
      kind: "endpoint",
    },
    {
      pattern: `${options.legacyPaths.crestBase}/[id]`,
      file: "legacy/crests/[id].ts",
      kind: "endpoint",
    },
  ];
}

export function getThemeVirtualConfig(
  options: ResolvedLowerLeagueManagerThemeOptions,
): ThemeVirtualConfig {
  return {
    base: options.base,
    title: options.title,
    paths: options.paths,
    pluginApiBase: options.pluginApiBase,
    legacyPaths: options.legacyRoutes ? options.legacyPaths : null,
  };
}

function packagedThemeFile(relativePath: string): string {
  // Both src/theme.ts and dist/theme.mjs live one directory below the package
  // root, so ../theme resolves to the packaged Astro route files.
  return fileURLToPath(new URL(`../theme/${relativePath}`, import.meta.url));
}

function themeConfigPlugin(config: ThemeVirtualConfig): VitePlugin {
  const resolvedId = `\0${THEME_VIRTUAL_CONFIG_ID}`;
  return {
    name: "lower-league-manager-theme-config",
    enforce: "pre",
    resolveId(id) {
      if (id === THEME_VIRTUAL_CONFIG_ID) {
        return resolvedId;
      }
      return null;
    },
    load(id) {
      if (id === resolvedId) {
        return `export default ${JSON.stringify(config)};`;
      }
      return null;
    },
  };
}

/**
 * Astro integration that injects the packaged starter league pages and legacy
 * Lower League Manager URL parity wrappers into an EmDash host site.
 *
 * ```ts
 * import { lowerLeagueManagerTheme } from "emdash-plugin-lower-league-manager/theme";
 *
 * export default defineConfig({
 *   integrations: [
 *     react(),
 *     lowerLeagueManagerTheme({ base: "/league" }),
 *     emdash({ plugins: [lowerLeagueManagerPlugin()] }),
 *   ],
 * });
 * ```
 */
export function lowerLeagueManagerTheme(
  userOptions: LowerLeagueManagerThemeOptions = {},
): AstroIntegration {
  const options = resolveLowerLeagueManagerThemeOptions(userOptions);
  const virtualConfig = getThemeVirtualConfig(options);
  const routes = [
    ...(options.starterTheme ? getStarterThemeRoutes(options) : []),
    ...(options.legacyRoutes ? getLegacyRouteDefinitions(options) : []),
  ];

  return {
    name: "lower-league-manager-theme",
    hooks: {
      "astro:config:setup": ({ injectRoute, updateConfig }) => {
        updateConfig({
          vite: {
            plugins: [themeConfigPlugin(virtualConfig)],
          },
        });
        for (const route of routes) {
          injectRoute({
            pattern: route.pattern,
            entrypoint: packagedThemeFile(route.file),
          });
        }
      },
    },
  };
}
