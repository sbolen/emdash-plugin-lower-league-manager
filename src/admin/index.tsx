import type { PluginAdminExports } from "emdash";
import { AdminShell } from "./AdminShell";
import "./styles.css";

export const pages: PluginAdminExports["pages"] = {
  "/": AdminShell,
};
