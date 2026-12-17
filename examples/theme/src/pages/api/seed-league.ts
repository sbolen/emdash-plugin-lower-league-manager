import type { APIRoute } from "astro";
import {
  createEmDashLeagueStorage,
  seedSampleLeague,
} from "emdash-plugin-lower-league-manager/server";

export const GET: APIRoute = async () => {
  const storage = await createEmDashLeagueStorage();
  await seedSampleLeague(storage);
  return Response.json({ ok: true });
};
