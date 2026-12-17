import * as React from "react";
import type { MatchDocument } from "../storage/schema";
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

interface FixtureFormState {
  id: number | null;
  competition_id: string;
  matchweek: string;
  home_team_id: string;
  away_team_id: string;
  venue_id: string;
  kickoff_at: string;
  status: string;
  home_score: string;
  away_score: string;
  notes: string;
}

function emptyForm(competitionId: number | null): FixtureFormState {
  return {
    id: null,
    competition_id: competitionId === null ? "" : String(competitionId),
    matchweek: "",
    home_team_id: "",
    away_team_id: "",
    venue_id: "",
    kickoff_at: "",
    status: "scheduled",
    home_score: "",
    away_score: "",
    notes: "",
  };
}

function formFromMatch(match: MatchDocument): FixtureFormState {
  return {
    id: match.id,
    competition_id: String(match.competition_id),
    matchweek: match.matchweek === null ? "" : String(match.matchweek),
    home_team_id: String(match.home_team_id),
    away_team_id: String(match.away_team_id),
    venue_id: match.venue_id === null ? "" : String(match.venue_id),
    kickoff_at: match.kickoff_at.slice(0, 16),
    status: match.status,
    home_score: match.home_score === null ? "" : String(match.home_score),
    away_score: match.away_score === null ? "" : String(match.away_score),
    notes: match.notes ?? "",
  };
}

function statusLabel(status: string): string {
  switch (status) {
    case "completed":
      return "Completed";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Canceled";
    default:
      return "Scheduled";
  }
}

function formatKickoff(value: string): string {
  return value.slice(0, 16).replace("T", " ");
}

export function FixturesPage() {
  const load = React.useCallback(async () => {
    const [matches, competitions, seasons, teams, venues] = await Promise.all([
      adminApi.matches.list(),
      adminApi.competitions.list(),
      adminApi.seasons.list(),
      adminApi.teams.list(),
      adminApi.venues.list(),
    ]);
    return {
      matches: matches.matches,
      liveMatchIds: matches.live_match_ids,
      competitions: competitions.competitions,
      seasons: seasons.seasons,
      teams: teams.teams,
      venues: venues.venues,
    };
  }, []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const matches = data?.matches ?? [];
  const liveMatchIds = data?.liveMatchIds ?? [];
  const competitions = data?.competitions ?? [];
  const seasons = data?.seasons ?? [];
  const teams = data?.teams ?? [];
  const venues = data?.venues ?? [];

  const defaultCompetitionId = competitions[0]?.id ?? null;
  const [form, setForm] = React.useState<FixtureFormState>(() =>
    emptyForm(null),
  );
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [filterSeason, setFilterSeason] = React.useState("");
  const [filterCompetition, setFilterCompetition] = React.useState("");
  const [filterStatus, setFilterStatus] = React.useState("");

  React.useEffect(() => {
    if (form.competition_id === "" && defaultCompetitionId !== null) {
      setForm((current) => ({
        ...current,
        competition_id: String(defaultCompetitionId),
      }));
    }
  }, [defaultCompetitionId, form.competition_id]);

  const update = <K extends keyof FixtureFormState>(
    key: K,
    value: FixtureFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const competitionName = (competitionId: number): string =>
    competitions.find((competition) => competition.id === competitionId)
      ?.name ?? `Competition ${competitionId}`;
  const competitionSeasonId = (competitionId: number): number | null =>
    competitions.find((competition) => competition.id === competitionId)
      ?.season_id ?? null;
  const teamName = (teamId: number): string =>
    teams.find((team) => team.id === teamId)?.name ?? `Team ${teamId}`;
  const venueName = (venueId: number | null): string =>
    venueId === null
      ? "—"
      : (venues.find((venue) => venue.id === venueId)?.name ??
        `Venue ${venueId}`);

  const filteredMatches = matches.filter((match) => {
    if (filterSeason) {
      const seasonId = Number(filterSeason);
      if (competitionSeasonId(match.competition_id) !== seasonId) {
        return false;
      }
    }
    if (
      filterCompetition &&
      match.competition_id !== Number(filterCompetition)
    ) {
      return false;
    }
    if (filterStatus && match.status !== filterStatus) {
      return false;
    }
    return true;
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        id: form.id ?? undefined,
        competition_id: form.competition_id,
        matchweek: form.matchweek,
        home_team_id: form.home_team_id,
        away_team_id: form.away_team_id,
        venue_id: form.venue_id || null,
        kickoff_at: form.kickoff_at,
        status: form.status,
        home_score: form.status === "completed" ? form.home_score : "",
        away_score: form.status === "completed" ? form.away_score : "",
        notes: form.notes,
      };
      if (form.id === null) {
        await adminApi.matches.create(payload);
        setNotice("Fixture created.");
      } else {
        await adminApi.matches.update(payload);
        setNotice(
          "Fixture saved. Public tables and stats update automatically.",
        );
      }
      setForm(
        emptyForm(
          form.competition_id
            ? Number(form.competition_id)
            : defaultCompetitionId,
        ),
      );
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (match: MatchDocument) => {
    if (
      !window.confirm(
        "Delete this fixture? This also deletes its box scores, events, and any live state.",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.matches.delete(match.id);
      if (form.id === match.id) {
        setForm(emptyForm(defaultCompetitionId));
      }
      setNotice("Fixture deleted.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Fixtures"
        description="Schedule fixtures, enter final scores, and manage postponements or cancellations."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />

      <section
        className="llm-admin-card"
        aria-labelledby="fixture-form-heading"
      >
        <h2 id="fixture-form-heading">
          {form.id === null ? "Add fixture" : "Edit fixture"}
        </h2>
        {form.id !== null && liveMatchIds.includes(form.id) ? (
          <div className="llm-admin-banner">
            This match is live. Use the{" "}
            <a href="/_emdash/admin/plugins/lower-league-manager/live">
              Live Console
            </a>{" "}
            to record events, finish, or cancel it. Saving a non-scheduled
            status here will end the live state.
          </div>
        ) : null}
        {competitions.length === 0 || teams.length < 2 ? (
          <p className="llm-admin-muted">
            Create a competition and at least two teams before adding fixtures.
          </p>
        ) : (
          <form className="llm-admin-form" onSubmit={handleSubmit}>
            <Field label="Competition" htmlFor="fixture-competition">
              <select
                id="fixture-competition"
                value={form.competition_id}
                required
                onChange={(event) =>
                  update("competition_id", event.target.value)
                }
              >
                {competitions.map((competition) => {
                  const season = seasons.find(
                    (entry) => entry.id === competition.season_id,
                  );
                  return (
                    <option key={competition.id} value={competition.id}>
                      {season ? `${season.name} · ` : ""}
                      {competition.name}
                    </option>
                  );
                })}
              </select>
            </Field>
            <Field label="Matchweek" htmlFor="fixture-matchweek">
              <input
                id="fixture-matchweek"
                type="number"
                min={1}
                step={1}
                value={form.matchweek}
                onChange={(event) => update("matchweek", event.target.value)}
              />
            </Field>
            <Field label="Home team" htmlFor="fixture-home-team">
              <select
                id="fixture-home-team"
                value={form.home_team_id}
                required
                onChange={(event) => update("home_team_id", event.target.value)}
              >
                <option value="">Choose a team</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Away team" htmlFor="fixture-away-team">
              <select
                id="fixture-away-team"
                value={form.away_team_id}
                required
                onChange={(event) => update("away_team_id", event.target.value)}
              >
                <option value="">Choose a team</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Venue" htmlFor="fixture-venue">
              <select
                id="fixture-venue"
                value={form.venue_id}
                onChange={(event) => update("venue_id", event.target.value)}
              >
                <option value="">No venue</option>
                {venues.map((venue) => (
                  <option key={venue.id} value={venue.id}>
                    {venue.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Kickoff" htmlFor="fixture-kickoff">
              <input
                id="fixture-kickoff"
                type="datetime-local"
                value={form.kickoff_at}
                required
                onChange={(event) => update("kickoff_at", event.target.value)}
              />
            </Field>
            <Field label="Status" htmlFor="fixture-status">
              <select
                id="fixture-status"
                value={form.status}
                onChange={(event) => update("status", event.target.value)}
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="postponed">Postponed</option>
                <option value="cancelled">Canceled</option>
              </select>
            </Field>
            <Field label="Home score" htmlFor="fixture-home-score">
              <input
                id="fixture-home-score"
                type="number"
                min={0}
                step={1}
                value={form.home_score}
                disabled={form.status !== "completed"}
                required={form.status === "completed"}
                onChange={(event) => update("home_score", event.target.value)}
              />
            </Field>
            <Field label="Away score" htmlFor="fixture-away-score">
              <input
                id="fixture-away-score"
                type="number"
                min={0}
                step={1}
                value={form.away_score}
                disabled={form.status !== "completed"}
                required={form.status === "completed"}
                onChange={(event) => update("away_score", event.target.value)}
              />
            </Field>
            <Field label="Notes" htmlFor="fixture-notes" wide>
              <textarea
                id="fixture-notes"
                value={form.notes}
                onChange={(event) => update("notes", event.target.value)}
              />
            </Field>
            <FormActions
              busy={busy}
              editing={form.id !== null}
              onCancel={() => setForm(emptyForm(defaultCompetitionId))}
            />
          </form>
        )}
      </section>

      <section
        className="llm-admin-card"
        aria-labelledby="fixtures-list-heading"
      >
        <h2 id="fixtures-list-heading">All fixtures</h2>
        <div className="llm-admin-toolbar">
          <Field label="Filter by season" htmlFor="fixture-filter-season">
            <select
              id="fixture-filter-season"
              value={filterSeason}
              onChange={(event) => setFilterSeason(event.target.value)}
            >
              <option value="">All seasons</option>
              {seasons.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Filter by competition"
            htmlFor="fixture-filter-competition"
          >
            <select
              id="fixture-filter-competition"
              value={filterCompetition}
              onChange={(event) => setFilterCompetition(event.target.value)}
            >
              <option value="">All competitions</option>
              {competitions.map((competition) => (
                <option key={competition.id} value={competition.id}>
                  {competition.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Filter by status" htmlFor="fixture-filter-status">
            <select
              id="fixture-filter-status"
              value={filterStatus}
              onChange={(event) => setFilterStatus(event.target.value)}
            >
              <option value="">All statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="postponed">Postponed</option>
              <option value="cancelled">Canceled</option>
            </select>
          </Field>
        </div>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Kickoff</th>
                <th>Competition</th>
                <th>Match</th>
                <th>Score / status</th>
                <th>Venue</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={6} />
              ) : filteredMatches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="llm-admin-empty">
                    No fixtures yet.
                  </td>
                </tr>
              ) : (
                filteredMatches.map((match) => {
                  const isLive = liveMatchIds.includes(match.id);
                  const scoreText =
                    match.status === "completed" &&
                    match.home_score !== null &&
                    match.away_score !== null
                      ? `${match.home_score}–${match.away_score}`
                      : statusLabel(match.status);
                  return (
                    <tr key={match.id}>
                      <td>
                        {formatKickoff(match.kickoff_at)}
                        {match.matchweek ? (
                          <div className="llm-admin-muted">
                            Matchweek {match.matchweek}
                          </div>
                        ) : null}
                      </td>
                      <td>{competitionName(match.competition_id)}</td>
                      <td>
                        <strong>
                          {teamName(match.home_team_id)} vs{" "}
                          {teamName(match.away_team_id)}
                        </strong>
                      </td>
                      <td>
                        {scoreText}{" "}
                        {isLive ? (
                          <span className="llm-admin-badge llm-admin-badge-live">
                            Live
                          </span>
                        ) : null}
                      </td>
                      <td>{venueName(match.venue_id)}</td>
                      <td>
                        <div className="llm-admin-cell-actions">
                          {isLive ? (
                            <a
                              className="llm-admin-button llm-admin-button-small"
                              href="/_emdash/admin/plugins/lower-league-manager/live"
                            >
                              Live Console
                            </a>
                          ) : null}
                          <button
                            className="llm-admin-button llm-admin-button-small"
                            type="button"
                            onClick={() => {
                              setForm(formFromMatch(match));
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
                            onClick={() => void handleDelete(match)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
