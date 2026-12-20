import type { PluginAdminExports } from "emdash";
import { AdminShell } from "./AdminShell";
import { BoxScoresPage } from "./BoxScoresPage";
import { CompetitionsPage } from "./CompetitionsPage";
import { ExportPage } from "./ExportPage";
import { FixturesPage } from "./FixturesPage";
import { ImportPage } from "./ImportPage";
import { LiveConsolePage } from "./LiveConsolePage";
import { PlayersPage } from "./PlayersPage";
import { RostersPage } from "./RostersPage";
import { SeasonsPage } from "./SeasonsPage";
import { TeamsPage } from "./TeamsPage";
import { VenuesPage } from "./VenuesPage";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";

export const pages: PluginAdminExports["pages"] = {
  "/": AdminShell,
  "/seasons": SeasonsPage,
  "/competitions": CompetitionsPage,
  "/venues": VenuesPage,
  "/teams": TeamsPage,
  "/players": PlayersPage,
  "/rosters": RostersPage,
  "/fixtures": FixturesPage,
  "/box-scores": BoxScoresPage,
  "/live": LiveConsolePage,
  "/export": ExportPage,
  "/import": ImportPage,
};
