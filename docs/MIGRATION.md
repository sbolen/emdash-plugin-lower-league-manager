# Migrating from a Lower League Manager D1/CSV deployment

The plugin uses EmDash plugin-storage documents, not the original Lower League Manager D1 schema. Existing league data can be migrated by mapping the admin CSV exports into the plugin's collections.

## Export order

Export from an existing Lower League Manager deployment in reference-first order:

1. Seasons
2. Venues
3. Teams
4. Players
5. Competitions and memberships
6. Rosters
7. Fixtures/results
8. Player box scores

## Field mapping

- Preserve numeric IDs for seasons, competitions, venues, teams, players, matches, and events so external links and stats references stay stable.
- Store slug values exactly as exported for public URLs.
- Map status `cancelled` to `cancelled` (displayed as "Canceled") and keep completed scores only for completed matches.
- Convert `team_crests` blobs by uploading images to the EmDash media library, then store `crest_media_id`, `crest_url`, and `crest_updated_at` on the team document.
- Preserve `photo_consent`: never copy a player photo URL unless consent was explicitly confirmed.
- Keep `match_events.related_player_id` as the assist provider for goals; clear player references when deleting players during migration.

## Verification

After import, compare the plugin's public standings, player stats, team stats, CSV exports, and fixture counts against the source deployment. Run `seedSampleLeague` only for local evaluation, not production data.

A dedicated streaming CSV importer is a planned follow-up; until then, use the admin routes or storage helpers in an isolated migration script and validate in a disposable EmDash environment before cutover.
