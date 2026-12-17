import * as React from "react";
import type { PlayerMatchStatDocument } from "../storage/schema";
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
  match_id: "",
  player_id: "",
  team_id: "",
  started: false,
  minutes_played: "0",
  goals: "0",
  assists: "0",
  yellow_cards: "0",
  red_cards: "0",
  clean_sheet: false,
  goals_conceded: "0",
});

export function BoxScoresPage() {
  const load = React.useCallback(async () => {
    const [scores, matches, teams, players, rosters] = await Promise.all([
      adminApi.boxScores.list(),
      adminApi.matches.list(),
      adminApi.teams.list(),
      adminApi.players.list(),
      adminApi.rosters.list(),
    ]);
    return {
      scores: scores.scores,
      matches: matches.matches,
      teams: teams.teams,
      players: players.players,
      rosters: rosters.entries,
    };
  }, []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [form, setForm] = React.useState(emptyForm);
  const [editing, setEditing] = React.useState<PlayerMatchStatDocument | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const scores = data?.scores ?? [];
  const matches = (data?.matches ?? [])
    .filter((m) => m.status === "completed")
    .slice()
    .reverse();
  const teams = data?.teams ?? [];
  const players = data?.players ?? [];
  const rosters = data?.rosters ?? [];
  const playerOptions = players.filter(
    (p) =>
      !form.team_id ||
      String(p.id) === form.player_id ||
      rosters.some(
        (r) => r.team_id === Number(form.team_id) && r.player_id === p.id,
      ),
  );
  const update = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((c) => ({ ...c, [k]: v }));
  const reset = () => {
    setForm(emptyForm());
    setEditing(null);
  };
  const selectedMatch = matches.find((m) => String(m.id) === form.match_id);
  const matchTeams = selectedMatch
    ? [selectedMatch.home_team_id, selectedMatch.away_team_id]
    : [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = { ...form, id: undefined };
      if (editing) {
        await adminApi.boxScores.update(payload);
        setNotice("Box score saved.");
      } else {
        await adminApi.boxScores.create(payload);
        setNotice("Box score recorded.");
      }
      reset();
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (score: PlayerMatchStatDocument) => {
    if (!window.confirm("Delete this box score row?")) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.boxScores.delete({
        match_id: score.match_id,
        player_id: score.player_id,
      });
      setNotice("Box score deleted.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const teamName = (id: number) =>
    teams.find((t) => t.id === id)?.name ?? `Team ${id}`;
  const playerName = (id: number) => {
    const p = players.find((x) => x.id === id);
    return p
      ? p.display_name || `${p.first_name} ${p.last_name}`
      : `Player ${id}`;
  };
  const matchLabel = (id: number) => {
    const m = matches.find((x) => x.id === id);
    return m
      ? `${m.kickoff_at.slice(0, 16).replace("T", " ")} · ${teamName(m.home_team_id)} vs ${teamName(m.away_team_id)}`
      : `Match ${id}`;
  };

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Box Scores"
        description="Record per-match player statistics for completed fixtures."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>{editing ? "Edit box score" : "Add box score"}</h2>
        {matches.length === 0 || players.length === 0 ? (
          <p className="llm-admin-muted">
            Complete a fixture and create players before entering box scores.
          </p>
        ) : (
          <form className="llm-admin-form" onSubmit={submit}>
            <Field label="Completed match" htmlFor="score-match">
              <select
                id="score-match"
                value={form.match_id}
                required
                disabled={!!editing}
                onChange={(e) => {
                  setForm((c) => ({
                    ...c,
                    match_id: e.target.value,
                    team_id: "",
                  }));
                }}
              >
                <option value="">Choose a match</option>
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {matchLabel(m.id)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Team" htmlFor="score-team">
              <select
                id="score-team"
                value={form.team_id}
                required
                disabled={!!editing || !selectedMatch}
                onChange={(e) => update("team_id", e.target.value)}
              >
                <option value="">Choose a team</option>
                {matchTeams.map((id) => (
                  <option key={id} value={id}>
                    {teamName(id)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Player" htmlFor="score-player">
              <select
                id="score-player"
                value={form.player_id}
                required
                disabled={!!editing}
                onChange={(e) => update("player_id", e.target.value)}
              >
                <option value="">Choose a player</option>
                {playerOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.first_name} {p.last_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Minutes played" htmlFor="score-minutes">
              <input
                id="score-minutes"
                type="number"
                min={0}
                step={1}
                value={form.minutes_played}
                onChange={(e) => update("minutes_played", e.target.value)}
              />
            </Field>
            <Field label="Goals" htmlFor="score-goals">
              <input
                id="score-goals"
                type="number"
                min={0}
                step={1}
                value={form.goals}
                onChange={(e) => update("goals", e.target.value)}
              />
            </Field>
            <Field label="Assists" htmlFor="score-assists">
              <input
                id="score-assists"
                type="number"
                min={0}
                step={1}
                value={form.assists}
                onChange={(e) => update("assists", e.target.value)}
              />
            </Field>
            <Field label="Yellow cards" htmlFor="score-yellow">
              <input
                id="score-yellow"
                type="number"
                min={0}
                step={1}
                value={form.yellow_cards}
                onChange={(e) => update("yellow_cards", e.target.value)}
              />
            </Field>
            <Field label="Red cards" htmlFor="score-red">
              <input
                id="score-red"
                type="number"
                min={0}
                step={1}
                value={form.red_cards}
                onChange={(e) => update("red_cards", e.target.value)}
              />
            </Field>
            <Field label="Goals conceded" htmlFor="score-conceded">
              <input
                id="score-conceded"
                type="number"
                min={0}
                step={1}
                value={form.goals_conceded}
                onChange={(e) => update("goals_conceded", e.target.value)}
              />
            </Field>
            <div className="llm-admin-field">
              <span className="llm-admin-hint">Flags</span>
              <label className="llm-admin-check">
                <input
                  type="checkbox"
                  checked={form.started}
                  onChange={(e) => update("started", e.target.checked)}
                />{" "}
                Started
              </label>
              <label className="llm-admin-check">
                <input
                  type="checkbox"
                  checked={form.clean_sheet}
                  onChange={(e) => update("clean_sheet", e.target.checked)}
                />{" "}
                Clean sheet
              </label>
            </div>
            <FormActions busy={busy} editing={!!editing} onCancel={reset} />
          </form>
        )}
      </section>
      <section className="llm-admin-card">
        <h2>All box scores</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Match</th>
                <th>Team</th>
                <th>Player</th>
                <th>Start/Min</th>
                <th>Goals/Assists</th>
                <th>Cards</th>
                <th>CS/GA</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={8} />
              ) : scores.length === 0 ? (
                <tr>
                  <td colSpan={8} className="llm-admin-empty">
                    No box scores recorded yet.
                  </td>
                </tr>
              ) : (
                scores.map((score) => (
                  <tr key={`${score.match_id}:${score.player_id}`}>
                    <td>{matchLabel(score.match_id)}</td>
                    <td>{teamName(score.team_id)}</td>
                    <td>{playerName(score.player_id)}</td>
                    <td>
                      {score.started === 1 ? "Started" : "Sub"} /{" "}
                      {score.minutes_played} min
                    </td>
                    <td>
                      {score.goals} G / {score.assists} A
                    </td>
                    <td>
                      {score.yellow_cards} Y / {score.red_cards} R
                    </td>
                    <td>
                      {score.clean_sheet === 1 ? "CS" : "—"} /{" "}
                      {score.goals_conceded} GA
                    </td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setEditing(score);
                            setForm({
                              match_id: String(score.match_id),
                              player_id: String(score.player_id),
                              team_id: String(score.team_id),
                              started: score.started === 1,
                              minutes_played: String(score.minutes_played),
                              goals: String(score.goals),
                              assists: String(score.assists),
                              yellow_cards: String(score.yellow_cards),
                              red_cards: String(score.red_cards),
                              clean_sheet: score.clean_sheet === 1,
                              goals_conceded: String(score.goals_conceded),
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
                          onClick={() => void remove(score)}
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
