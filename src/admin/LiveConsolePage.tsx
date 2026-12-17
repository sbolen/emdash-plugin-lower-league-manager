import * as React from "react";
import type { LiveMatchSnapshot } from "../lib/public-data";
import { adminApi } from "./api";
import {
  AdminPageHeader,
  ErrorBanner,
  Field,
  LoadingRow,
  SuccessBanner,
  useAdminResource,
} from "./ui";

const EVENT_TYPES = [
  ["goal", "Goal"],
  ["penalty_scored", "Penalty scored"],
  ["penalty_saved", "Penalty saved"],
  ["yellow_card", "Yellow card"],
  ["red_card", "Red card"],
] as const;

export function LiveConsolePage() {
  const load = React.useCallback(async () => {
    const [matches, teams, players, rosters] = await Promise.all([
      adminApi.matches.list(),
      adminApi.teams.list(),
      adminApi.players.list(),
      adminApi.rosters.list(),
    ]);
    return {
      matches: matches.matches,
      liveMatchIds: matches.live_match_ids,
      teams: teams.teams,
      players: players.players,
      rosters: rosters.entries,
    };
  }, []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [snapshot, setSnapshot] = React.useState<LiveMatchSnapshot | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [eventType, setEventType] = React.useState("goal");
  const [teamId, setTeamId] = React.useState("");
  const [playerId, setPlayerId] = React.useState("");
  const [assistId, setAssistId] = React.useState("");
  const [minute, setMinute] = React.useState("0");
  const [stoppage, setStoppage] = React.useState("0");

  const matches = data?.matches ?? [];
  const liveIds = data?.liveMatchIds ?? [];
  const teams = data?.teams ?? [];
  const players = data?.players ?? [];
  const rosters = data?.rosters ?? [];
  const candidates = matches.filter(
    (m) => m.status === "scheduled" || liveIds.includes(m.id),
  );
  const teamName = (id: number) =>
    teams.find((t) => t.id === id)?.name ?? `Team ${id}`;
  const playerName = (id: number) => {
    const p = players.find((x) => x.id === id);
    return p
      ? p.display_name || `${p.first_name} ${p.last_name}`
      : `Player ${id}`;
  };
  const matchLabel = (m: (typeof matches)[number]) =>
    `${m.kickoff_at.slice(0, 16).replace("T", " ")} · ${teamName(m.home_team_id)} vs ${teamName(m.away_team_id)}${liveIds.includes(m.id) ? " · LIVE" : ""}`;

  const loadState = React.useCallback(
    async (matchId: number) => {
      try {
        const result = await adminApi.live.state(matchId);
        setSnapshot(result.snapshot);
        setTeamId((current) => current || String(result.snapshot.homeTeamId));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [setError],
  );

  React.useEffect(() => {
    if (selectedId !== null) void loadState(selectedId);
  }, [selectedId, loadState]);

  const run = async (action: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      if (message) setNotice(message);
      await reload();
      if (selectedId !== null) await loadState(selectedId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const addEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedId === null) return;
    await run(
      () =>
        adminApi.live.event({
          match_id: selectedId,
          team_id: teamId,
          event_type: eventType,
          player_id: playerId || null,
          related_player_id: assistId || null,
          minute,
          stoppage_minute: stoppage,
        }),
      "Event recorded.",
    );
    setPlayerId("");
    setAssistId("");
    setMinute("0");
    setStoppage("0");
  };

  const teamRoster = snapshot
    ? rosters
        .filter((r) => r.season_id > 0 && r.team_id === Number(teamId))
        .map((r) => r.player_id)
    : [];
  const teamPlayers = players.filter((p) => teamRoster.includes(p.id));
  const playerOptions = teamPlayers.length > 0 ? teamPlayers : players;

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Live Console"
        description="Start a match, record live events, undo mistakes, and publish the final score."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>Choose a match</h2>
        <div className="llm-admin-toolbar">
          <Field label="Scheduled or live match" htmlFor="live-match-select">
            <select
              id="live-match-select"
              value={selectedId ?? ""}
              onChange={(e) => {
                setSelectedId(e.target.value ? Number(e.target.value) : null);
                setSnapshot(null);
              }}
            >
              <option value="">Choose a match</option>
              {candidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {matchLabel(m)}
                </option>
              ))}
            </select>
          </Field>
          <button
            className="llm-admin-button"
            type="button"
            disabled={loading || busy}
            onClick={() => void reload()}
          >
            Refresh
          </button>
        </div>
      </section>

      {selectedId !== null && snapshot ? (
        <>
          <section className="llm-admin-card">
            <h2>
              {snapshot.homeTeamName} vs {snapshot.awayTeamName}
            </h2>
            <p>
              <strong>
                {snapshot.homeScore ?? "–"}–{snapshot.awayScore ?? "–"}
              </strong>{" "}
              <span className="llm-admin-badge">
                {snapshot.status === "live" ? "Live" : snapshot.status}
              </span>
              {snapshot.status === "live" && snapshot.startedAt ? (
                <span className="llm-admin-muted">
                  {" "}
                  · Started {new Date(snapshot.startedAt).toLocaleTimeString()}
                </span>
              ) : null}
            </p>
            <div className="llm-admin-cell-actions">
              {snapshot.status === "scheduled" ? (
                <button
                  className="llm-admin-button llm-admin-button-primary"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => adminApi.live.start(selectedId),
                      "Match started live.",
                    )
                  }
                >
                  Start match
                </button>
              ) : null}
              {snapshot.status === "live" ? (
                <>
                  <button
                    className="llm-admin-button llm-admin-button-primary"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Finish this match and publish the final score?",
                        )
                      )
                        void run(
                          () => adminApi.live.finish(selectedId),
                          "Match finished and published.",
                        );
                    }}
                  >
                    Finish match
                  </button>
                  <button
                    className="llm-admin-button llm-admin-button-danger"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Cancel this live match? Events and live stats will be removed.",
                        )
                      )
                        void run(
                          () => adminApi.live.cancel(selectedId),
                          "Live match canceled.",
                        );
                    }}
                  >
                    Cancel live match
                  </button>
                </>
              ) : null}
            </div>
          </section>

          {snapshot.status === "live" ? (
            <>
              <section className="llm-admin-card">
                <h2>Add event</h2>
                <form className="llm-admin-form" onSubmit={addEvent}>
                  <Field label="Team" htmlFor="live-team">
                    <select
                      id="live-team"
                      value={teamId}
                      onChange={(e) => {
                        setTeamId(e.target.value);
                        setPlayerId("");
                        setAssistId("");
                      }}
                    >
                      <option value={snapshot.homeTeamId}>
                        {snapshot.homeTeamName}
                      </option>
                      <option value={snapshot.awayTeamId}>
                        {snapshot.awayTeamName}
                      </option>
                    </select>
                  </Field>
                  <Field label="Event" htmlFor="live-event-type">
                    <select
                      id="live-event-type"
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value)}
                    >
                      {EVENT_TYPES.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Player (optional)" htmlFor="live-player">
                    <select
                      id="live-player"
                      value={playerId}
                      onChange={(e) => setPlayerId(e.target.value)}
                    >
                      <option value="">Team-only event</option>
                      {playerOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.display_name || `${p.first_name} ${p.last_name}`}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Assist (optional)" htmlFor="live-assist">
                    <select
                      id="live-assist"
                      value={assistId}
                      onChange={(e) => setAssistId(e.target.value)}
                    >
                      <option value="">No assist</option>
                      {playerOptions
                        .filter((p) => String(p.id) !== playerId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.display_name || `${p.first_name} ${p.last_name}`}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Minute" htmlFor="live-minute">
                    <input
                      id="live-minute"
                      type="number"
                      min={0}
                      max={150}
                      step={1}
                      value={minute}
                      onChange={(e) => setMinute(e.target.value)}
                    />
                  </Field>
                  <Field label="Stoppage" htmlFor="live-stoppage">
                    <input
                      id="live-stoppage"
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                      value={stoppage}
                      onChange={(e) => setStoppage(e.target.value)}
                    />
                  </Field>
                  <div className="llm-admin-form-actions">
                    <button
                      className="llm-admin-button llm-admin-button-primary"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? "Saving…" : "Add event"}
                    </button>
                  </div>
                </form>
              </section>
              <section className="llm-admin-card">
                <h2>Timeline</h2>
                <div className="llm-admin-table-wrap">
                  <table className="llm-admin-table">
                    <thead>
                      <tr>
                        <th>Minute</th>
                        <th>Team</th>
                        <th>Event</th>
                        <th>Player</th>
                        <th>Assist</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.events.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="llm-admin-empty">
                            No events recorded yet.
                          </td>
                        </tr>
                      ) : (
                        snapshot.events.map((ev) => (
                          <tr key={ev.id}>
                            <td>
                              {ev.minute}
                              {ev.stoppageMinute > 0
                                ? `+${ev.stoppageMinute}`
                                : ""}
                              '
                            </td>
                            <td>{ev.teamName}</td>
                            <td>
                              {(EVENT_TYPES.find(
                                ([v]) => v === ev.eventType,
                              )?.[1] ?? ev.eventType) +
                                (ev.reason === "second_yellow"
                                  ? " (2nd yellow)"
                                  : "")}
                            </td>
                            <td>{ev.playerName ?? "—"}</td>
                            <td>{ev.assistName ?? "—"}</td>
                            <td>
                              <button
                                className="llm-admin-button llm-admin-button-small llm-admin-button-danger"
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void run(
                                    () => adminApi.live.undo(selectedId, ev.id),
                                    "Event undone.",
                                  )
                                }
                              >
                                Undo
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : null}
        </>
      ) : loading ? (
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <tbody>
              <LoadingRow colSpan={1} />
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
