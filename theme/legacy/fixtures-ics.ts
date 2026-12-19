import type { APIRoute } from "astro";
import {
  buildFixturesIcs,
  loadFixturesPage,
} from "emdash-plugin-lower-league-manager/server";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const { season, fixtures } = await loadFixturesPage(url);
  if (!season) {
    return new Response("No season found.", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(buildFixturesIcs(season, fixtures.matches), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition":
        'inline; filename="lower-league-manager-fixtures.ics"',
      "cache-control": "public, max-age=300",
    },
  });
};
