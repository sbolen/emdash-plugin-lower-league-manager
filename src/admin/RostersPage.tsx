import * as React from "react";
import type { SquadMemberDocument } from "../storage/schema";
import { formatShirtNumber } from "../lib/validation";
import { adminApi } from "./api";
import {
  AdminPageHeader,
  ErrorBanner,
  Field,
  FormActions,
  LoadingRow,
  SuccessBanner,
  useAdminResource,
} from "./ui";

const emptyForm = () => ({
  season_id: "",
  team_id: "",
  player_id: "",
  shirt_number: "",
});

export function RostersPage() {
  const load = React.useCallback(async () => {
    const [entries, seasons, teams, players] = await Promise.all([
      adminApi.rosters.list(),
      adminApi.seasons.list(),
      adminApi.teams.list(),
      adminApi.players.list(),
    ]);
    return {
      entries: entries.entries,
      seasons: seasons.seasons,
      teams: teams.teams,
      players: players.players,
    };
  }, []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [form, setForm] = React.useState(emptyForm);
  const [editing, setEditing] = React.useState<SquadMemberDocument | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const entries = data?.entries ?? [];
  const seasons = data?.seasons ?? [];
  const teams = data?.teams ?? [];
  const players = data?.players ?? [];
  const update = (k: keyof typeof form, v: string) =>
    setForm((c) => ({ ...c, [k]: v }));
  const reset = () => {
    setForm(emptyForm());
    setEditing(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        ...form,
        shirt_number: form.shirt_number === "" ? null : form.shirt_number,
      };
      if (editing) {
        await adminApi.rosters.update(payload);
        setNotice("Roster entry saved.");
      } else {
        await adminApi.rosters.create(payload);
        setNotice("Player added to roster.");
      }
      reset();
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entry: SquadMemberDocument) => {
    if (!window.confirm("Remove this player from the roster?")) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.rosters.delete({
        season_id: entry.season_id,
        team_id: entry.team_id,
        player_id: entry.player_id,
      });
      if (
        editing &&
        editing.season_id === entry.season_id &&
        editing.team_id === entry.team_id &&
        editing.player_id === entry.player_id
      )
        reset();
      setNotice("Roster entry removed.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const seasonName = (id: number) =>
    seasons.find((s) => s.id === id)?.name ?? `Season ${id}`;
  const teamName = (id: number) =>
    teams.find((t) => t.id === id)?.name ?? `Team ${id}`;
  const playerName = (id: number) => {
    const p = players.find((x) => x.id === id);
    return p
      ? p.display_name || `${p.first_name} ${p.last_name}`
      : `Player ${id}`;
  };

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Rosters"
        description="Assign players to season squads with optional shirt numbers."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>{editing ? "Edit roster entry" : "Add roster entry"}</h2>
        {seasons.length === 0 || teams.length === 0 || players.length === 0 ? (
          <p className="llm-admin-muted">
            Create at least one season, team, and player first.
          </p>
        ) : (
          <form className="llm-admin-form" onSubmit={submit}>
            <Field label="Season" htmlFor="roster-season">
              <select
                id="roster-season"
                value={form.season_id}
                required
                disabled={!!editing}
                onChange={(e) => update("season_id", e.target.value)}
              >
                <option value="">Choose a season</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Team" htmlFor="roster-team">
              <select
                id="roster-team"
                value={form.team_id}
                required
                disabled={!!editing}
                onChange={(e) => update("team_id", e.target.value)}
              >
                <option value="">Choose a team</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Player" htmlFor="roster-player">
              <select
                id="roster-player"
                value={form.player_id}
                required
                disabled={!!editing}
                onChange={(e) => update("player_id", e.target.value)}
              >
                <option value="">Choose a player</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.first_name} {p.last_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Shirt number" htmlFor="roster-shirt">
              <input
                id="roster-shirt"
                type="text"
                inputMode="numeric"
                pattern="0|00|[1-9][0-9]?"
                maxLength={2}
                placeholder="0 / 00 / 1-99"
                value={form.shirt_number}
                onChange={(e) => update("shirt_number", e.target.value)}
              />
            </Field>
            <FormActions busy={busy} editing={!!editing} onCancel={reset} />
          </form>
        )}
      </section>
      <section className="llm-admin-card">
        <h2>All roster entries</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Season</th>
                <th>Team</th>
                <th>Player</th>
                <th>Shirt</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={5} />
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="llm-admin-empty">
                    No roster entries yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr
                    key={`${entry.season_id}:${entry.team_id}:${entry.player_id}`}
                  >
                    <td>{seasonName(entry.season_id)}</td>
                    <td>{teamName(entry.team_id)}</td>
                    <td>{playerName(entry.player_id)}</td>
                    <td className="llm-admin-numeric">
                      {formatShirtNumber(entry.shirt_number)}
                    </td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setEditing(entry);
                            setForm({
                              season_id: String(entry.season_id),
                              team_id: String(entry.team_id),
                              player_id: String(entry.player_id),
                              shirt_number: formatShirtNumber(
                                entry.shirt_number,
                                "",
                              ),
                            });
                            setNotice(null);
                            setError(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="llm-admin-button llm-admin-button-small llm-admin-button-danger"
                          type="button"
                          disabled={busy}
                          onClick={() => void remove(entry)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
