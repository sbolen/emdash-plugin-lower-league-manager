# Host integration checklist

Use this checklist when adding the plugin to an EmDash Astro site.

1. Install the package tarball or release from the plugin repository. After updating the plugin package while the dev server is running, restart it so Vite rebuilds the plugin admin entrypoint (see [Local dev cache](#local-dev-cache)).
2. Register `lowerLeagueManagerPlugin()` in `emdash({ plugins: [...] })` in `astro.config.mjs`.
3. Import `emdash-plugin-lower-league-manager/styles.css` in the site layout or theme stylesheet, or use the packaged starter theme layout which imports it for you.
4. Add public pages using either the packaged `lowerLeagueManagerTheme()` integration (recommended) or custom wrappers copied from `examples/theme`.
5. Verify public pages render with seeded or migrated data.
6. Create real EmDash accounts and invite at least one Editor (role level 40) or Admin (level 50) who will manage league data.
7. Register the plugin settings (default season/competition slugs, live refresh interval) in EmDash plugin settings.
8. Run the [fresh-host verification](#fresh-host-verification) checklist before cutover.

## Packaged starter theme and URL parity

Add the theme integration alongside `emdash()` in `astro.config.mjs`:

```ts
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import { lowerLeagueManagerPlugin } from "emdash-plugin-lower-league-manager";
import { lowerLeagueManagerTheme } from "emdash-plugin-lower-league-manager/theme";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
  integrations: [
    react(),
    lowerLeagueManagerTheme({ title: "My League" }),
    emdash({
      database: d1({ binding: "DB", session: "auto" }),
      storage: r2({ binding: "MEDIA" }),
      plugins: [lowerLeagueManagerPlugin()],
    }),
  ],
});
```

The integration injects the packaged starter pages through Astro's route injection API, so no files need to be copied into the host repository. The starter layout imports the plugin stylesheet, renders league navigation, and includes a System/Light/Dark theme toggle using the `llm-theme` storage key and `data-mode` root attribute.

| Option               | Default                                       | Purpose                                                                                                           |
| -------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `base`               | `""`                                          | Mount starter pages under a prefix, for example `"/league"` gives `/league/table`, `/league/fixtures`, and so on. |
| `title`              | `"League"`                                    | Header title shown in the starter layout.                                                                         |
| `starterTheme`       | `true`                                        | Set `false` to inject only the legacy URL parity endpoints.                                                       |
| `legacyRoutes`       | `true`                                        | Set `false` to omit the legacy URL wrappers.                                                                      |
| `legacy.apiBase`     | `"/api/public"`                               | Override the legacy API wrapper base path.                                                                        |
| `legacy.fixturesIcs` | `"/fixtures.ics"`                             | Override the legacy calendar path.                                                                                |
| `legacy.crestBase`   | `"/crests"`                                   | Override the legacy crest redirect base path.                                                                     |
| `pluginApiBase`      | `"/_emdash/api/plugins/lower-league-manager"` | Override the plugin public API base used as the redirect target.                                                  |

Starter pages are mounted at these paths (with `base` prepended when configured):

- `/table`
- `/fixtures`
- `/teams`
- `/teams/[slug]`
- `/players`
- `/players/[slug]`
- `/player-stats`
- `/team-stats`
- `/live`
- `/live/[id]`

Use `starterTheme: false` when the host has its own page design and layout; keep the integration enabled for legacy URL parity, or copy/adapt the routes in [`examples/theme`](../examples/theme) and pass custom `paths` to the plugin components.

### URL parity wrappers

The packaged integration adds these legacy routes automatically. Query strings are preserved:

| Legacy path                     | Behavior                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| `/api/public/standings`         | `308` to `/_emdash/api/plugins/lower-league-manager/standings`                             |
| `/api/public/standings.csv`     | `308` to `/_emdash/api/plugins/lower-league-manager/csv/standings`                         |
| `/api/public/fixtures`          | `308` to `/_emdash/api/plugins/lower-league-manager/fixtures`                              |
| `/api/public/fixtures.csv`      | `308` to `/_emdash/api/plugins/lower-league-manager/csv/fixtures`                          |
| `/api/public/player-stats`      | `308` to `/_emdash/api/plugins/lower-league-manager/player-stats`                          |
| `/api/public/player-stats.csv`  | `308` to `/_emdash/api/plugins/lower-league-manager/csv/player-stats`                      |
| `/api/public/team-stats`        | `308` to `/_emdash/api/plugins/lower-league-manager/team-stats`                            |
| `/api/public/team-stats.csv`    | `308` to `/_emdash/api/plugins/lower-league-manager/csv/team-stats`                        |
| `/api/public/matches/<id>/live` | `308` to `/_emdash/api/plugins/lower-league-manager/live?matchId=<id>` (`no-store`)        |
| `/fixtures.ics`                 | Serves the iCalendar feed directly from the fixture loader (`public, max-age=300`)         |
| `/crests/<id>`                  | `302` to the team's versioned EmDash media URL, or `404` when the team or crest is missing |

Unknown `/api/public/*` paths return `404`. The plugin's raw routes intentionally return plain JSON/CSV/ICS rather than EmDash's `{ success, data }` envelope.

## Theme ownership

EmDash plugins cannot serve arbitrary public HTML routes. The host theme owns `/table`, `/fixtures`, `/teams`, `/teams/[slug]`, `/players`, `/players/[slug]`, `/player-stats`, `/team-stats`, `/live`, and `/live/[id]`; the plugin supplies the loaders and components to keep those wrappers thin. The packaged starter theme is an optional host-side integration that injects those wrappers for you.

## Theme modes (system / light / dark)

The plugin stylesheet supports the standard EmDash/host theme conventions:

- Follows `prefers-color-scheme` by default (system mode).
- Honors explicit root modes via `data-mode="light|dark"` (EmDash admin convention), `data-theme="light|dark"`, or `.light` / `.dark` classes.
- Admin CSS follows EmDash's resolved `[data-mode]` attribute and Kumo tokens rather than overriding the admin's own theme.
- Sets an appropriate `color-scheme` so native controls, scrollbars, and form inputs match.

The host theme is responsible for persisting the user's System/Light/Dark preference and setting `data-mode` on the document root before paint. The packaged starter layout implements this with `localStorage` key `llm-theme` and a `data-theme-toggle` button, matching the standalone Lower League Manager app.

## Scheduled storage-index sync

EmDash materializes the plugin's declared storage indexes (including unique indexes) on `_plugin_storage` and records them in `_plugin_indexes`. It runs that sync automatically:

- Before any state-changing (`POST`/`PUT`/`PATCH`/`DELETE`) plugin route, returning `503 STORAGE_INDEXES_NOT_READY` if the index sync cannot complete (for example, existing duplicate values block a unique index).
- On EmDash's scheduled maintenance tick (cron tasks, scheduled publishing, cleanup, and index sync).

On Node/Bun hosts, EmDash's built-in timer scheduler drives scheduled maintenance automatically. On Cloudflare Workers there are no long-lived timers, so wire the Worker's `scheduled()` handler to EmDash's scheduled task runner and add a Cron Trigger. Merge this with the generated Astro fetch handler (or call `runScheduledTasks()` from your existing scheduled handler):

```ts
// Cloudflare Worker entrypoint (merged with the Astro adapter fetch handler)
import { runScheduledTasks } from "emdash/middleware";

export default {
  async scheduled(_controller, _env, ctx) {
    ctx.waitUntil(runScheduledTasks());
  },
};
```

```toml
# wrangler.toml / wrangler.jsonc equivalent
[triggers]
crons = ["*/15 * * * *"]
```

The plugin ships a helper to sync only this plugin's indexes immediately, for example from a trusted host maintenance endpoint or `withEmDashRuntime()` task. On EmDash 1.8+ it calls `ensureStorageIndexesSynced(pluginId)`; on EmDash 1.0.x, where indexes are synced during runtime initialization and scheduled maintenance, it falls back to `runScheduledTasks()`:

```ts
import { withEmDashRuntime } from "emdash/middleware";
import { syncLeagueStorageIndexes } from "emdash-plugin-lower-league-manager/server";

const ok = await withEmDashRuntime((runtime) =>
  syncLeagueStorageIndexes(runtime),
);
if (!ok) throw new Error("Could not materialize lower-league-manager indexes.");
```

If a unique index fails to materialize because existing rows contain duplicate slugs, shirt keys, membership keys, or box-score keys, resolve the duplicates in plugin storage and re-run the sync or wait for the next EmDash tick. In local development EmDash's dev bridge invokes scheduled maintenance automatically.

## Home venue maps and CSP

Home venue maps use [MapLibre GL JS](https://maplibre.org/) with
[OpenFreeMap](https://openfreemap.org/) vector tiles and OpenStreetMap data.
There is no map API key or server-side network call: the admin Venues page and
public `TeamProfile` load tiles directly from `https://tiles.openfreemap.org`
in the browser, and MapLibre displays the required OpenFreeMap/OpenStreetMap
attribution automatically. Venue coordinates are optional; existing venues
without coordinates simply omit the map.

Store coordinates on each venue under **Venues** by clicking/dragging the map
marker or entering latitude/longitude manually. There is no hosted geocoding
call in the plugin; the admin form offers a one-shot address search against
OpenStreetMap Nominatim (explicit search button only, no autocomplete) and
keeps coordinates to 6 decimal places for precise placement. Cache results by
saving the venue coordinates.

If the host site sets a Content-Security-Policy, allow the map host and
MapLibre's worker/blob assets as needed, for example:

```text
connect-src 'self' https://tiles.openfreemap.org https://nominatim.openstreetmap.org;
img-src 'self' data: blob: https://tiles.openfreemap.org;
worker-src 'self' blob:;
```

## Fresh-host verification

Use this checklist on a disposable fresh EmDash host (or a staging deployment) before cutover:

1. **Install and configure**
   - Install the plugin package, register `lowerLeagueManagerPlugin()`, and add `lowerLeagueManagerTheme()` to `astro.config.mjs`.
   - Ensure D1/R2 bindings are configured for the chosen adapter, apply EmDash migrations, and run `npm run dev`.
2. **Populate data**
   - For a disposable evaluation host, seed the sample league with the example `api/seed-league` route.
   - For real data, run the migration importer from [`docs/MIGRATION.md`](./MIGRATION.md) with `dryRun: true`, review the validation report, then apply and re-run to confirm all rows report `unchanged`. Alternatively, use the admin Import tab to upload `<dataset>.csv` files with dry run enabled first.
3. **Verify starter pages**
   - Confirm all pages return `200` and render navigation, sorted tables, filters, and links with the expected `base` prefix:
     - `/table`, `/fixtures`, `/teams`, `/teams/<slug>`
     - `/players`, `/players/<slug>`, `/player-stats`, `/team-stats`
     - `/live`, `/live/<match-id>`
   - Confirm missing team/player/match slugs return `404` with a helpful message.
   - Toggle the theme button through System, Light, and Dark; reload and confirm the preference persists and `data-mode` matches the resolved mode.
   - Open a team profile whose home venue has coordinates and confirm the OpenFreeMap/MapLibre map renders a marker with attribution and an “Open in OpenStreetMap” link; confirm a venue without coordinates hides the map.
   - Check layouts at desktop, 390 px, and 320 px widths.
4. **Verify plugin data routes**
   - Check JSON responses for `/standings`, `/player-stats`, `/team-stats`, `/fixtures`, and `/live?matchId=<id>`.
   - Check CSV downloads and the fixture ICS feed (`/_emdash/api/plugins/lower-league-manager/ics/fixtures`) with expected cache headers.
   - Confirm inactive players are hidden and player photos only render when consent is confirmed. Check a player with a nationality shows its name and flag on the profile page.
   - Confirm the first state-changing admin call succeeds after EmDash materializes plugin storage indexes (no persistent `STORAGE_INDEXES_NOT_READY` response). If it does not, run `syncLeagueStorageIndexes()` or trigger the host scheduled task and check for duplicate unique keys.
5. **Verify legacy URL parity**
   - Request `/api/public/standings`, `/api/public/standings.csv`, `/api/public/fixtures`, `/api/public/fixtures.csv`, `/api/public/player-stats`, `/api/public/player-stats.csv`, `/api/public/team-stats`, and `/api/public/team-stats.csv`; each should redirect with its query string intact and return the same data as the plugin route.
   - Request `/api/public/matches/<id>/live`; it should redirect to the no-store live route and return the match snapshot.
   - Request `/fixtures.ics`; confirm `text/calendar`, the attachment/inline filename behavior, and fixture events.
   - Request `/crests/<team-id>`; confirm a `302` to the versioned media URL, and a `404` for a team without a crest.
   - Request an unknown `/api/public/unknown` path; confirm `404`.
6. **Verify admin workflows**
   - Open the plugin admin page and confirm every tab loads without console errors.
   - Create or edit a fixture/result and confirm standings, stats, and exports update immediately (the read-model cache is invalidated on mutation).
   - In the Live Console, start a match, add and undo events, finish a match, and cancel a live match; confirm public live polling stops for terminal states.
   - On the Players tab, set a nationality and choose/upload a player photo from the media library; verify the public player profile and consent rules.
   - On the Venues tab, pick/drag a map marker or enter coordinates, save, and confirm the team's public page shows the updated home venue map; verify clearing coordinates hides the map.
   - On the Import tab, upload a small `<dataset>.csv` in dry-run mode and confirm the report; then apply if testing on a disposable host.
   - If MCP tools are enabled and consented in EmDash plugin settings, call the `league_summary` and `standings` tools from an MCP client and confirm `schedule_fixture` creates a scheduled fixture while `record_match_result` rejects live matches.
7. **Build and deploy check**
   - Run the host typecheck/build command (`npm run typecheck`, `npm run build`) and deploy to a staging environment.
   - Re-run the route, redirect, cache-header, and admin checks against the staging URL before pointing production DNS at the new site.

## Local dev cache

The plugin's admin entrypoint is shipped as TSX source and compiled by the host's Vite dev server. If the plugin admin page reports a JSX runtime error such as `_jsxDEV is not a function` after installing or updating the plugin package, Vite is serving a stale optimized dependency. Clear the cache and restart Astro:

```sh
rm -rf node_modules/.vite
npm run dev
```
