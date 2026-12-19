# Host integration checklist

Use this checklist when adding the plugin to an EmDash Astro site.

1. Install the package tarball or release from the plugin repository. After updating the plugin package while the dev server is running, restart it so Vite rebuilds the plugin admin entrypoint (see [Local dev cache](#local-dev-cache)).
2. Register `lowerLeagueManagerPlugin()` in `emdash({ plugins: [...] })` in `astro.config.mjs`.
3. Import `emdash-plugin-lower-league-manager/styles.css` in the site layout or theme stylesheet.
4. Add route wrappers using the page loaders and components listed in `examples/theme`, or copy the example routes.
5. Import `emdash-plugin-lower-league-manager/styles.css` and verify public pages render with seeded data.
6. Create real EmDash accounts and invite at least one Editor (role level 40) or Admin (level 50) who will manage league data.
7. Register the plugin settings (default season/competition slugs, live refresh interval) in EmDash plugin settings.
8. Verify:
   - `/table` defaults to current season and first league competition
   - entering a completed result updates standings and stats immediately
   - player photos require confirmed consent and inactive players are hidden
   - public JSON, CSV, ICS, and live routes respond with expected cache headers
   - the admin Live Console can start, record/undo events, finish, and cancel a match
   - a completed match stops public live polling and shows final copy

## URL parity

Plugin data routes live under `/_emdash/api/plugins/lower-league-manager/`.
If an existing Lower League Manager site links to legacy paths such as:

- `/api/public/standings`
- `/api/public/fixtures.csv`
- `/api/public/matches/<id>/live`
- `/fixtures.ics`
- `/crests/<id>`

add thin Astro redirect/wrapper routes in the host theme. The plugin's raw routes intentionally return plain JSON/CSV/ICS rather than EmDash's `{ success, data }` envelope, so existing consumers can be adapted with minimal changes. `/crests/[id]` should point to the EmDash media library URL selected for each team.

## Theme ownership

EmDash plugins cannot serve arbitrary public HTML routes. The host theme owns `/table`, `/fixtures`, `/teams`, `/teams/[slug]`, `/players`, `/players/[slug]`, `/player-stats`, `/team-stats`, `/live`, and `/live/[id]`; the plugin supplies the loaders and components to keep those wrappers thin.

## Theme modes (system / light / dark)

The plugin stylesheet supports the standard EmDash/host theme conventions:

- Follows `prefers-color-scheme` by default (system mode).
- Honors explicit root modes via `data-mode="light|dark"` (EmDash admin convention), `data-theme="light|dark"`, or `.light` / `.dark` classes.
- Admin CSS follows EmDash's resolved `[data-mode]` attribute and Kumo tokens rather than overriding the admin's own theme.
- Sets an appropriate `color-scheme` so native controls, scrollbars, and form inputs match.

The host theme is responsible for persisting the user's System/Light/Dark preference and setting `data-mode` on the document root before paint. The standalone Lower League Manager app uses `localStorage` key `llm-theme` with a `system | light | dark` preference and a `data-theme-toggle` button as the reference implementation.

## Local dev cache

The plugin's admin entrypoint is shipped as TSX source and compiled by the host's Vite dev server. If the plugin admin page reports a JSX runtime error such as `_jsxDEV is not a function` after installing or updating the plugin package, Vite is serving a stale optimized dependency. Clear the cache and restart Astro:

```sh
rm -rf node_modules/.vite
npm run dev
```
