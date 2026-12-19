import type { APIRoute } from "astro";
import { resolveLegacyPublicRedirect } from "emdash-plugin-lower-league-manager/server";

export const prerender = false;

export const GET: APIRoute = ({ params, url }) => {
  const redirect = resolveLegacyPublicRedirect(params.path, url.searchParams);
  if (!redirect) {
    return new Response("Not found.", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(null, {
    status: 308,
    headers: {
      location: new URL(redirect.target, url).toString(),
      "cache-control": redirect.live ? "no-store" : "public, max-age=60",
    },
  });
};
