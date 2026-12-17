# Example theme routes

These files show the small theme integration layer required by
`emdash-plugin-lower-league-manager`. They are reference snippets for an EmDash
Astro site, not a standalone project. Copy the routes you need into your site's
`src/pages/` tree (the example mounts them under `/league` to avoid collisions
with an existing theme).

- `src/layouts/LeagueLayout.astro` imports the plugin stylesheet
  (`emdash-plugin-lower-league-manager/styles.css`).
- `src/pages/league/*` import public components from
  `emdash-plugin-lower-league-manager/astro` and pass data returned by page
  loaders from `emdash-plugin-lower-league-manager/server`.
- `src/pages/fixtures.ics.ts` provides the `/fixtures.ics` calendar feed.
  Components point at the plugin's built-in `ics/fixtures` route by default;
  pass `paths={{ fixturesIcs: "/fixtures.ics" }}` if you want the theme route.
- `src/pages/api/seed-league.ts` writes the sample league for local evaluation.
  **Remove it or gate it to local development; do not ship an unauthenticated
  seed endpoint to production.**
