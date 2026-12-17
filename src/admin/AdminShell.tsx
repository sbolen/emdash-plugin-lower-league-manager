import * as React from "react";
import { BoxScoresPage } from "./BoxScoresPage";
import { BrandingPage } from "./BrandingPage";
import { CompetitionsPage } from "./CompetitionsPage";
import { ExportPage } from "./ExportPage";
import { FixturesPage } from "./FixturesPage";
import { LiveConsolePage } from "./LiveConsolePage";
import { PlayersPage } from "./PlayersPage";
import { RostersPage } from "./RostersPage";
import { SeasonsPage } from "./SeasonsPage";
import { TeamsPage } from "./TeamsPage";
import { VenuesPage } from "./VenuesPage";

const TABS = [
  { key: "seasons", label: "Seasons", Component: SeasonsPage },
  { key: "competitions", label: "Competitions", Component: CompetitionsPage },
  { key: "venues", label: "Venues", Component: VenuesPage },
  { key: "teams", label: "Teams", Component: TeamsPage },
  { key: "players", label: "Players", Component: PlayersPage },
  { key: "rosters", label: "Rosters", Component: RostersPage },
  { key: "fixtures", label: "Fixtures", Component: FixturesPage },
  { key: "box-scores", label: "Box Scores", Component: BoxScoresPage },
  { key: "live", label: "Live Console", Component: LiveConsolePage },
  { key: "league", label: "League Crest", Component: BrandingPage },
  { key: "export", label: "Export", Component: ExportPage },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function tabFromHash(): TabKey {
  if (typeof window === "undefined") return "seasons";
  const hash = window.location.hash.replace(/^#/, "");
  return TABS.some((tab) => tab.key === hash) ? (hash as TabKey) : "seasons";
}

export function AdminShell() {
  const [active, setActive] = React.useState<TabKey>("seasons");

  React.useEffect(() => {
    setActive(tabFromHash());
    const onChange = () => setActive(tabFromHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const selectTab = (key: TabKey) => {
    setActive(key);
    window.history.replaceState(null, "", `#${key}`);
  };

  const activeTab = TABS.find((tab) => tab.key === active) ?? TABS[0];
  const ActivePage = activeTab.Component;

  return (
    <div className="llm-admin-shell">
      <nav
        className="llm-admin-tabs"
        aria-label="Lower League Manager sections"
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`llm-tab-${tab.key}`}
            aria-selected={active === tab.key}
            aria-controls="llm-admin-tab-panel"
            className={
              active === tab.key
                ? "llm-admin-tab llm-admin-tab-active"
                : "llm-admin-tab"
            }
            onClick={() => selectTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <div
        id="llm-admin-tab-panel"
        role="tabpanel"
        aria-labelledby={`llm-tab-${active}`}
      >
        <ActivePage />
      </div>
    </div>
  );
}
