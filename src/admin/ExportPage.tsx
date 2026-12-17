import * as React from "react";
import { downloadAdminCsv } from "./api";
import { AdminPageHeader, ErrorBanner, SuccessBanner } from "./ui";

const DATASETS: Array<{ key: string; label: string; description: string }> = [
  {
    key: "standings",
    label: "League table",
    description: "Current season and competition standings.",
  },
  {
    key: "fixtures",
    label: "Fixtures & results",
    description: "Every fixture in the selected/default season.",
  },
  {
    key: "player-stats",
    label: "Player stats",
    description: "Season player aggregates from completed box scores.",
  },
  {
    key: "team-stats",
    label: "Team stats",
    description: "Team season table and totals.",
  },
  {
    key: "rosters",
    label: "Rosters",
    description: "Season squads, shirt numbers, and player slugs.",
  },
  {
    key: "players",
    label: "Players",
    description: "All players including inactive records and photo consent.",
  },
  {
    key: "teams",
    label: "Teams",
    description: "Team names, slugs, venues, and notes.",
  },
  {
    key: "venues",
    label: "Venues",
    description: "Grounds, addresses, and notes.",
  },
];

export function ExportPage() {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const download = async (key: string, label: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const blob = await downloadAdminCsv(key);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lower-league-manager-${key}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(`${label} CSV downloaded.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Export"
        description="Download CSV exports of league, team, player, fixture, and club data."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>CSV downloads</h2>
        <p className="llm-admin-muted">
          Exports use the plugin's configured default season and competition
          unless the host supplies query parameters.
        </p>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Dataset</th>
                <th>Description</th>
                <th>Download</th>
              </tr>
            </thead>
            <tbody>
              {DATASETS.map((dataset) => (
                <tr key={dataset.key}>
                  <td>
                    <strong>{dataset.label}</strong>
                  </td>
                  <td>{dataset.description}</td>
                  <td>
                    <button
                      className="llm-admin-button llm-admin-button-small"
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void download(dataset.key, dataset.label)}
                    >
                      {busy === dataset.key ? "Preparing…" : "Download CSV"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
