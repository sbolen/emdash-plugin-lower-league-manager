import * as React from "react";
import { BoxScoresPage } from "./BoxScoresPage";
import { BrandingPage } from "./BrandingPage";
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
  { key: "import", label: "Import", Component: ImportPage },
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

  const selectTab = (key: TabKey, focusTab = false) => {
    setActive(key);
    window.history.replaceState(null, "", `#${key}`);
    if (focusTab) {
      window.requestAnimationFrame(() => {
        document.getElementById(`llm-tab-${key}`)?.focus();
      });
    }
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = (index + 1) % TABS.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = (index - 1 + TABS.length) % TABS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = TABS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextTab = TABS[nextIndex];
    if (nextTab) {
      selectTab(nextTab.key, true);
    }
  };

  const activeTab = TABS.find((tab) => tab.key === active) ?? TABS[0];
  const ActivePage = activeTab.Component;

  return (
    <div className="llm-admin-shell">
      <nav
        className="llm-admin-tabs"
        role="tablist"
        aria-label="Lower League Manager sections"
        aria-orientation="horizontal"
      >
        {TABS.map((tab, index) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`llm-tab-${tab.key}`}
            aria-selected={active === tab.key}
            aria-controls="llm-admin-tab-panel"
            tabIndex={active === tab.key ? 0 : -1}
            className={
              active === tab.key
                ? "llm-admin-tab llm-admin-tab-active"
                : "llm-admin-tab"
            }
            onClick={() => selectTab(tab.key)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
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
