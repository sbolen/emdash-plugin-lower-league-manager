import type { PluginAdminExports } from "emdash";
import { CompetitionsPage } from "./CompetitionsPage";
import { FixturesPage } from "./FixturesPage";
import { SeasonsPage } from "./SeasonsPage";
import { TeamsPage } from "./TeamsPage";
import { VenuesPage } from "./VenuesPage";
import "./styles.css";

export const pages: PluginAdminExports["pages"] = {
  "/seasons": SeasonsPage,
  "/competitions": CompetitionsPage,
  "/venues": VenuesPage,
  "/teams": TeamsPage,
  "/fixtures": FixturesPage,
};
