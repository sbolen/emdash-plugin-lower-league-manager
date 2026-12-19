import type { APIRoute } from "astro";
import { loadTeamCrestUrl } from "emdash-plugin-lower-league-manager/server";

export const prerender = false;

export const GET: APIRoute = async ({ params, url }) => {
  const crestUrl = await loadTeamCrestUrl(params.id);
  if (!crestUrl) {
    return new Response("Crest not found.", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(null, {
    status: 302,
    headers: {
      location: new URL(crestUrl, url).toString(),
      "cache-control": "public, max-age=300",
    },
  });
};
