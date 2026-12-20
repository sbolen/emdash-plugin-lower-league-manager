# EmDash Plugin: Lower League Manager

An MIT-licensed [EmDash](https://emdashcms.com/) native plugin that brings
[Lower League Manager](https://github.com/lower-league-manager) league management
and public league display to an EmDash-powered Astro site.

The plugin is club-agnostic and self-hostable. It is focused on manual data
entry, uses Lower League Manager's pure stats engine and design system, and
keeps the public display layer accessible and mobile-friendly.

**Status:** Phase 1 foundation and read-only display are implemented, along with
the Phase 2 admin models: seasons, competitions, venues, teams, players,
rosters, fixtures, and box scores. Live matchday controls, player nationality
and media-library photo selection, home venue maps, an admin CSV importer,
read-model caching, concurrency hardening, and private MCP tools are
implemented (see [Roadmap](#roadmap)).

## What is included

- A native EmDash plugin (`id: "lower-league-manager"`) with declared storage
  collections, public read-only API routes, private admin routes, and generated
  settings.
- Typed storage/query helpers and a sample fictional league seed.
- The pure TypeScript stats engine, validation helpers, CSV/ICS exports,
  crest validation helpers, and live timeline formatting ported from Lower
  League Manager with their unit tests.
- Admin management pages inside EmDash for seasons, competitions and
  memberships, venues, teams, and fixtures/results, backed by a tested mutation
  layer with validation and explicit cascades.
- Public Astro display components:
  - `LeagueTable`
  - `FixturesTable`
  - `TeamsDirectory`
  - `TeamProfile`
  - `VenueMap`
  - `PlayersDirectory`
  - `PlayerProfile`
  - `PlayerStatsTable`
  - `TeamStatsTables`
  - `LiveMatchScoreboard`
  - `LiveEventTimeline`
  - `LiveMatchesList`
- Read-only public JSON, CSV, calendar, and live snapshot routes.
- A streaming, idempotent migration importer for existing Lower League Manager
  CSV bundles or D1 databases, with validation reports, plus an admin Import
  page for dry-run or applied CSV uploads (see
  [`docs/MIGRATION.md`](./docs/MIGRATION.md)).
- Private MCP tools for league summaries, standings, fixtures, player stats,
  live matches, player listings, fixture scheduling, and result recording.
- Versioned read-model caching for public routes and a KV lease lock that
  serializes multi-document mutations.
- A packaged starter theme Astro integration with injected pages and legacy URL
  parity wrappers (see [`docs/HOST_INTEGRATION.md`](./docs/HOST_INTEGRATION.md)).
- Theme-side server page loaders so host Astro routes stay thin.
- Example theme routes in [`examples/theme`](./examples/theme).

## Requirements

- Node.js `^22.23.4 || ^24.22.0 || >=26.12.0`
- An EmDash `1.x` site using Astro `>=7.0.0` (tested against EmDash `1.0.1`
  and `1.8.0`)
- npm for this package (the host EmDash site may use pnpm or npm)

## Install

This is a native EmDash plugin, so it runs in the same process as the host
site. Install it from a published npm package or a local tarball, then register
its descriptor in `astro.config.mjs`.

```sh
npm pack
# in the EmDash site:
npm install /path/to/emdash-plugin-lower-league-manager-0.4.0.tgz
```

```ts
// astro.config.mjs
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import { lowerLeagueManagerPlugin } from "emdash-plugin-lower-league-manager";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
  integrations: [
    react(),
    emdash({
      database: d1({ binding: "DB", session: "auto" }),
      storage: r2({ binding: "MEDIA" }),
      plugins: [lowerLeagueManagerPlugin()],
    }),
  ],
});
```

Native plugins have full access to the host process and are not sandboxed.
Install them only from trusted sources. Native packages cannot be published to
the EmDash registry; distribution is npm plus the host's `astro.config.mjs`.

## Updating the plugin

This is a native EmDash plugin, so updates are dependency updates and deploys
rather than a one-click admin update button. The host site owns the installed
version.

From npm (once published):

```sh
# npm
npm install emdash-plugin-lower-league-manager@latest
# or pin a specific release
npm install emdash-plugin-lower-league-manager@0.4.0

# pnpm
pnpm add emdash-plugin-lower-league-manager@latest
```

Then rebuild and deploy the host site:

```sh
npm run build
npm run deploy
```

From a release tarball:

```sh
# download the tarball from the GitHub Release, or build it from a checkout:
# npm pack
npm install /path/to/emdash-plugin-lower-league-manager-0.4.0.tgz
npm run build
npm run deploy
```

What to expect:

- Existing plugin storage documents and plugin settings are preserved across
  updates. Back up the host database before major updates as a precaution.
- New fields should be added compatibly; review release notes/changelog for any
  required operator action.
- EmDash synchronizes declared storage indexes during its scheduled plugin
  index pass; unique indexes cannot be created until existing duplicate data is
  resolved.
- Native plugins have no admin capability-consent prompt. Review each release
  before updating, especially if capabilities, allowed hosts, or storage
  declarations changed.
- To roll back, install the previous package version or tarball and redeploy.
- The package version, descriptor version, and `createPlugin()` version are
  kept in sync by the plugin maintainer. The current peer targets are EmDash
  `^1.0.1`, Astro `>=7.0.0`, and React `^18 || ^19`; CI checks the plugin
  against EmDash `1.0.1` and `1.8.0`.
- In local development, restart the Astro dev server or clear
  `node_modules/.vite` after installing a new plugin tarball so Vite rebuilds
  the plugin admin entrypoint.

Maintainer release checklist:

1. Update the version in `package.json` and `PLUGIN_VERSION` in
   `src/storage/schema.ts` (they must match).
2. Run `npm run check` and `npm run build`.
3. Run `npm pack` and verify the tarball contents.
4. Commit, tag `vX.Y.Z`, and publish a GitHub Release with the tarball.
5. Publish to npm when authenticated (`npm publish --access public` for the
   chosen package name/scope).

## Starter theme and URL parity

The package ships an optional Astro integration that injects starter league
pages and legacy URL wrappers into a host EmDash site:

```ts
import react from "@astrojs/react";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import { lowerLeagueManagerPlugin } from "emdash-plugin-lower-league-manager";
import { lowerLeagueManagerTheme } from "emdash-plugin-lower-league-manager/theme";

export default defineConfig({
  output: "server",
  integrations: [
    react(),
    lowerLeagueManagerTheme({ title: "My League" }),
    emdash({ plugins: [lowerLeagueManagerPlugin()] }),
  ],
});
```

The integration registers `/table`, `/fixtures`, `/teams`,
`/teams/[slug]`, `/players`, `/players/[slug]`, `/player-stats`,
`/team-stats`, `/live`, and `/live/[id]` (optionally under a `base` prefix),
plus legacy `/api/public/*`, `/fixtures.ics`, and `/crests/[id]` wrappers.
Set `starterTheme: false` to add only the legacy parity endpoints, or
`legacyRoutes: false` to skip them. The starter layout imports the plugin
stylesheet and includes a System/Light/Dark theme toggle. See
[`docs/HOST_INTEGRATION.md`](./docs/HOST_INTEGRATION.md) for options, parity
mappings, and the fresh-host verification checklist.

## Theme integration

Import the component stylesheet once in the site layout or theme stylesheet:

```astro
---
import "emdash-plugin-lower-league-manager/styles.css";
---
```

Then add thin route wrappers. The page loaders read the plugin's EmDash storage
and settings from the host runtime, so no extra API hop is needed:

```astro
---
// src/pages/table.astro
import { LeagueTable } from "emdash-plugin-lower-league-manager/astro";
import { loadTablePage } from "emdash-plugin-lower-league-manager/server";

const { context, standings, selectedColumns } = await loadTablePage(Astro.url);
---

<LeagueTable
  context={context}
  standings={standings}
  selectedColumns={selectedColumns}
/>
```

Complete route examples are in [`examples/theme/src/pages/league`](./examples/theme/src/pages/league):

| Purpose              | Loader                           | Component             |
| -------------------- | -------------------------------- | --------------------- |
| League table         | `loadTablePage(url)`             | `LeagueTable`         |
| Fixtures and results | `loadFixturesPage(url)`          | `FixturesTable`       |
| Teams directory      | `loadTeamsPage(url)`             | `TeamsDirectory`      |
| Team profile         | `loadTeamProfilePage(slug, url)` | `TeamProfile`         |
| Players directory    | `loadPlayersPage(url)`           | `PlayersDirectory`    |
| Player profile       | `loadPlayerProfilePage(slug)`    | `PlayerProfile`       |
| Player stats         | `loadPlayerStatsPage(url)`       | `PlayerStatsTable`    |
| Team stats           | `loadTeamStatsPage(url)`         | `TeamStatsTables`     |
| Live matchday list   | `loadLiveIndexPage()`            | `LiveMatchesList`     |
| Live match center    | `loadLiveMatchPage(id)`          | `LiveMatchScoreboard` |

Components accept a `paths` prop (`Partial<PublicPaths>`) to customize link
targets. Defaults match Lower League Manager paths (`/table`, `/fixtures`,
`/teams`, `/players`, `/player-stats`, `/team-stats`, `/live`) and the plugin's
API base (`/_emdash/api/plugins/lower-league-manager`).

### URL parity notes

EmDash plugins cannot register arbitrary public Astro HTML routes on their own,
so the host theme owns pages such as `/table`, `/teams/[slug]`, and
`/live/[id]`. The plugin serves raw data routes under
`/_emdash/api/plugins/lower-league-manager/...`. The optional
`lowerLeagueManagerTheme()` integration injects starter pages and legacy
`/api/public/*`, `/fixtures.ics`, and `/crests/[id]` parity wrappers. For
custom themes, point components at custom routes with the `paths` prop and use
the reference routes in [`examples/theme`](./examples/theme).

## Plugin routes

All routes are mounted at `/_emdash/api/plugins/lower-league-manager/<route>`.
Public routes return plain JSON/text (not EmDash's `{ success, data }`
envelope) so their shapes match Lower League Manager's public API.

| Route                                   | Access                       | Response                                      |
| --------------------------------------- | ---------------------------- | --------------------------------------------- |
| `standings?season=&competition=`        | Public GET                   | JSON: season, competition, scoring, standings |
| `player-stats?season=&competition=`     | Public GET                   | JSON: player season aggregates                |
| `team-stats?season=&competition=`       | Public GET                   | JSON: team standings and completed results    |
| `fixtures?season=&team=&opponent=`      | Public GET                   | JSON: season, filters, matches                |
| `csv/standings?season=&competition=`    | Public GET                   | CSV download with UTF-8 BOM                   |
| `csv/fixtures?season=&team=&opponent=`  | Public GET                   | CSV download                                  |
| `csv/player-stats?season=&competition=` | Public GET                   | CSV download                                  |
| `csv/team-stats?season=&competition=`   | Public GET                   | CSV download                                  |
| `ics/fixtures?season=&team=&opponent=`  | Public GET                   | iCalendar feed (`text/calendar`)              |
| `live?matchId=`                         | Public GET                   | Live/completed snapshot JSON (`no-store`)     |
| `status`                                | Private, `plugins:read`      | Plugin version and resolved settings          |
| `mcp/<tool>`                            | Private POST, `plugins:read` | Validated JSON responses for MCP tool routes  |

Public JSON/CSV/calendar routes set `Cache-Control: public, max-age=60`
(`ics/fixtures` uses `max-age=300`; `live` uses `no-store`). Missing season,
competition, or match data returns `404`. Successful public read-model
responses are also cached in plugin KV for 60 seconds (300 seconds for the
calendar feed). Every mutation through the plugin's mutation layer bumps a KV
generation counter, so admin, MCP, live-console, and importer writes invalidate
cached responses immediately; `live` snapshots are never cached.

## Admin management

Once the plugin is registered and an EmDash administrator is signed in, the
plugin appears in the admin sidebar with these pages:

| Page         | Path                                                       | Manages                                                                                       |
| ------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Seasons      | `/_emdash/admin/plugins/lower-league-manager/seasons`      | Season names, dates, scoring, tiebreakers, current season                                     |
| Competitions | `/_emdash/admin/plugins/lower-league-manager/competitions` | Divisions/cups/friendlies and team memberships                                                |
| Venues       | `/_emdash/admin/plugins/lower-league-manager/venues`       | Grounds, addresses, map coordinates, and map marker picker                                    |
| Teams        | `/_emdash/admin/plugins/lower-league-manager/teams`        | Team names, short names, home venues, crest URL/media reference                               |
| Fixtures     | `/_emdash/admin/plugins/lower-league-manager/fixtures`     | Fixtures, states, and final scores                                                            |
| Players      | `/_emdash/admin/plugins/lower-league-manager/players`      | Profiles, positions, nationality, photo URL/media picker/upload, photo consent, active status |
| Rosters      | `/_emdash/admin/plugins/lower-league-manager/rosters`      | Season squads and shirt numbers                                                               |
| Box Scores   | `/_emdash/admin/plugins/lower-league-manager/box-scores`   | Per-match player statistics for completed fixtures                                            |
| Live Console | `/_emdash/admin/plugins/lower-league-manager/live`         | Start matches, add/undo live events, finish/cancel                                            |
| Import       | `/_emdash/admin/plugins/lower-league-manager/import`       | Dry-run or apply CSV bundle imports                                                           |

Creating or editing a completed result immediately updates the plugin's public
standings, stats, CSV exports, and calendar feed because all aggregates remain
derived from stored results.

Admin write routes live under
`/_emdash/api/plugins/lower-league-manager/admin/<resource>/<action>` (`list`,
`create`, `update`, `delete`). They require `plugins:read`, which EmDash grants
to Editors and Admins (role level 40 and above), plus the `X-EmDash-Request: 1`
CSRF header that EmDash's `apiFetch()` sends automatically. The admin client
surfaces validation and conflict messages from the mutation layer. The
generated plugin settings form remains under EmDash's Admin-only
`plugins:manage` permission.

The mutation layer in `src/mutations/` is also covered by unit tests directly.
It allocates numeric IDs through an atomic KV counter seeded from existing IDs,
enforces unique slugs/names and cross-field rules, performs explicit cascades
because EmDash plugin storage has no foreign keys or multi-document
transactions, and serializes state-changing operations through a KV lease lock
(`withMutationLock`) so cascades, season current-flag changes, roster checks,
live events, score updates, and imports cannot interleave. The lock is released
in `finally`, expires automatically if a Worker is evicted, and bumps the
read-cache generation counter after writes.

Team crests and player photos can be uploaded to the EmDash media library or
selected from its image list; custom URL/media-ID fields remain available.
Player nationalities use ISO 3166-1 alpha-2 codes plus the four UK home nations
(`GB-ENG`, `GB-SCT`, `GB-WLS`, `GB-NIR`) and accept country names on CSV import
or mutation input.

## Home venue maps

Venues support optional decimal `latitude` and `longitude` fields (backward
compatible with existing venue documents). The admin Venues page includes a
MapLibre map picker backed by [OpenFreeMap](https://openfreemap.org/) vector
tiles and OpenStreetMap data: search a street address (one-shot OpenStreetMap
Nominatim lookup from the admin browser, no API key or autocomplete), click
the map, drag the marker, or edit/paste the coordinate fields manually. The
picker focuses at street-level zoom and stores coordinates to 6 decimal places
for precise placement. No plugin server-side network capability is required.

When a team's home venue has coordinates, `TeamProfile` renders a `VenueMap`
with a marker and an “Open in OpenStreetMap” link. MapLibre displays the
required OpenFreeMap/OpenStreetMap attribution automatically. Hosts with a
strict Content-Security-Policy should allow `https://tiles.openfreemap.org` for
map tiles/styles and `https://nominatim.openstreetmap.org` for admin address
search (and `blob:` in `worker-src`/`script-src` if MapLibre worker assets are
blocked); see the CSP notes in
[`docs/HOST_INTEGRATION.md`](./docs/HOST_INTEGRATION.md). The map is hidden
when a venue has no coordinates.

Admin pages currently use plain React controls with plugin-scoped styles, so
they do not require a specific Kumo version in the host site.

## MCP tools

The plugin registers private JSON POST routes and MCP tool definitions through
`definePlugin({ mcp: { tools } })`. MCP tools are disabled until enabled and
consented for the plugin in EmDash's plugin settings, and each tool call
requires the caller's session to have `plugins:read` (Editor or Admin). Inputs
are validated with strict Zod schemas both by the MCP server and by each route.

| Tool                  | Purpose                                                                |
| --------------------- | ---------------------------------------------------------------------- |
| `league_summary`      | Seasons, current competition, teams, active player count, live matches |
| `standings`           | Standings for optional `season` and `competition` slugs                |
| `fixtures`            | Fixtures/results with optional `season`, `team`, `opponent` filters    |
| `player_stats`        | Player season aggregates for optional season/competition slugs         |
| `live_matches`        | Currently live matches with scores and timestamps                      |
| `list_players`        | Player profiles with nationality, active status, consent-gated photo   |
| `schedule_fixture`    | Create a scheduled fixture in an existing competition                  |
| `record_match_result` | Record a completed score for a non-live fixture (marked destructive)   |

There are deliberately no delete tools. Mutating tools go through the same
mutation layer (and lock) as the admin UI, and `record_match_result` refuses to
overwrite a match that is currently live.

## Admin polish and readiness

- The Teams page and Players page include EmDash media-library pickers for image assets, with URL/media-ID fields still available for custom values.
- The Venues page includes a MapLibre/OpenFreeMap location picker plus manual latitude/longitude fields; Team profiles show the home venue map.
- The Import page uploads a named CSV bundle, runs a dry-run validation by default, can upload crests to the media library, and displays dataset counts and row-level issues.
- The Export page downloads CSV datasets (standings, fixtures, player stats, team stats, rosters, players, teams, venues) through CSRF-protected private routes.
- Box-score entry filters player choices by the selected team's roster when rosters exist.
- Fixtures show live-state warnings and link directly to the Live Console.
- See [`docs/HOST_INTEGRATION.md`](./docs/HOST_INTEGRATION.md) for the host-site checklist and URL-parity guidance, and [`docs/MIGRATION.md`](./docs/MIGRATION.md) for migrating existing Lower League Manager data.

## Settings

The plugin uses EmDash's generated settings form (`admin.settingsSchema`) and
`ctx.settings`:

| Setting                  | Type   | Default | Purpose                                                                                                                       |
| ------------------------ | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `defaultSeasonSlug`      | string | blank   | Season used when no `?season=` parameter is supplied. Blank falls back to the current or most recent season.                  |
| `defaultCompetitionSlug` | string | blank   | Competition used when no `?competition=` parameter is supplied. Blank falls back to the first league, then first competition. |
| `liveRefreshSeconds`     | number | `12`    | Polling interval for public live match pages (5–120 seconds).                                                                 |

Defaults are applied by the plugin at read time because EmDash does not
materialize schema defaults.

## Permissions and security

- The plugin declares only EmDash's `media:read` and `media:write` capabilities
  (for admin media selection, uploads, and importer crest uploads) and no
  allowed hosts; it does not use `content:*`, `users:*`, or `network:*`
  capabilities.
- Public read routes are explicitly marked `public: true`; they are read-only.
- `status`, all admin management routes, and all MCP tool routes are private
  and require `plugins:read`, so EmDash Editors and Admins can manage league
  data while lower roles are denied. The generated settings form and MCP tool
  enablement/consent remain Admin-only under EmDash's `plugins:manage`. Private
  plugin routes without an explicit permission otherwise default to
  `plugins:manage`.
- MCP inputs are validated with strict Zod schemas; the only mutation tools are
  fixture scheduling and result recording, with no delete operations exposed.
- Public components escape data through Astro, and CSV exports use RFC 4180
  quoting plus formula-injection protection.
- Player privacy rules are preserved: only active players appear publicly, and
  `photo_url` is only exposed when `photo_consent = 1`.
- Venue maps load OpenFreeMap tiles directly in the visitor's browser with
  required OpenStreetMap attribution; the plugin makes no server-side map
  requests and stores only the venue's chosen coordinates.
- The example `api/seed-league` route is for local evaluation only. Do not
  deploy an unauthenticated seed endpoint.

## Data model and storage

The plugin uses EmDash plugin storage collections (`ctx.storage`) with
declared indexes and unique indexes:

| Collection                | Lower League Manager concept                          |
| ------------------------- | ----------------------------------------------------- |
| `seasons`                 | Seasons, scoring, tiebreakers, current flag           |
| `competitions`            | League/cup/friendly competitions by season            |
| `competition_memberships` | Teams entered in a competition                        |
| `venues`                  | Grounds, addresses, optional map coordinates          |
| `teams`                   | Teams, optional home venue, crest media reference/URL |
| `players`                 | Player profiles, photo URL and consent flag           |
| `squad_members`           | Season/team/player roster with optional shirt number  |
| `matches`                 | Fixtures/results, with denormalized `season_id`       |
| `player_match_stats`      | Per-match box scores                                  |
| `live_matches`            | In-progress live scores (presence marks a match live) |
| `match_events`            | Goals, penalties, cards, assists                      |

Documents keep numeric IDs in their data (matching Lower League Manager) while
the EmDash storage document ID is the stringified ID (or a composite key such
as `season:team:player` for relation rows).

Storage notes:

- Composite unique indexes cover slugs, competition memberships, roster
  membership, shirt numbers (`shirt_key`), box-score keys, and event IDs.
- Partial rules such as "only one current season" cannot be expressed as
  EmDash unique indexes; mutation code must enforce them.
- EmDash plugin storage has no foreign keys or cascade deletes and conditional
  writes are atomic per document, not across collections. Mutation code performs
  explicit cascades/cleanup and wraps state-changing operations in a KV lease
  lock (`withMutationLock`) so a multi-document sequence is not interleaved by
  another request. The lease has a 15-second expiry to recover from evicted
  Workers; it is not a database transaction, so backups are still recommended
  before large destructive operations.
- EmDash provisions declared indexes (including unique indexes) automatically:
  before state-changing plugin routes, and on its scheduled maintenance tick.
  Until indexes are materialized, state-changing plugin routes can return
  `503 STORAGE_INDEXES_NOT_READY`; unique-index creation also fails if existing
  data has duplicates, which must be resolved first. Hosts should ensure the
  EmDash scheduled task runner is active and can call
  `syncLeagueStorageIndexes()` from `emdash-plugin-lower-league-manager/server`
  to force an immediate sync. See the scheduled sync section in
  [`docs/HOST_INTEGRATION.md`](./docs/HOST_INTEGRATION.md).
- Crests are intended to use EmDash media URLs stored as `crest_url` (with
  `crest_media_id` and `crest_updated_at`). The ported crest validators enforce
  PNG/JPEG/WebP, 1 MB, and 2048 px limits when admin uploads are added.

## Migrating existing data

Use the migration importer to move an existing Lower League Manager D1 database
or full-fidelity CSV bundle into the plugin's EmDash storage collections:

```ts
import {
  formatMigrationReport,
  importLegacyLeague,
} from "emdash-plugin-lower-league-manager/migration";
import { createCsvDirectorySource } from "emdash-plugin-lower-league-manager/migration/node";
import { createD1LegacySource } from "emdash-plugin-lower-league-manager/migration";
```

Run with `dryRun: true` first and inspect the validation report. Hosts that
prefer not to call the importer from code can use the admin **Import** page to
upload CSV files named after their datasets (for example `seasons.csv`,
`teams.csv`, `players.csv`), validate with a dry run, then apply; crests upload
to the EmDash media library. See [`docs/MIGRATION.md`](./docs/MIGRATION.md) for
the dataset/column reference, admin upload limits, D1 source, crest upload
callback, field rules, and verification checklist.

## Local development

```sh
npm install
npm run typecheck
npm test
npm run build
npm run check
```

Seed the sample fictional league into a local EmDash host by calling
`createEmDashLeagueStorage()` and `seedSampleLeague(storage)` from
`emdash-plugin-lower-league-manager/server` (see
[`examples/theme/src/pages/api/seed-league.ts`](./examples/theme/src/pages/api/seed-league.ts)).

## Roadmap

1. **Phase 2 — Admin management:** complete for core models, including media
   pickers for team crests and player photos, player nationality, admin CSV
   exports, admin CSV imports, and optional MCP tools.
2. **Phase 3 — Live matchday:** admin live console is implemented (start, add
   event, undo, finish/cancel). Browser/mobile accessibility verification and
   live polling completion checks pass on desktop, 390 px, and 320 px viewports
   in a fresh host.
3. **Follow-ups:** optional theme widgets/embedded display blocks and additional
   MCP write tools if a host needs them.

## License

MIT. Portions are derived from Lower League Manager, also MIT licensed; see
[`LICENSE`](./LICENSE).
