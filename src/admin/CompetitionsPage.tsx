import * as React from "react";
import type { SeasonDocument, TeamDocument } from "../storage/schema";
import { adminApi, type CompetitionWithTeams } from "./api";
import {
  AdminPageHeader,
  ErrorBanner,
  Field,
  FormActions,
  LoadingRow,
  SuccessBanner,
  useAdminResource,
} from "./ui";

interface CompetitionFormState {
  id: number | null;
  season_id: string;
  name: string;
  slug: string;
  kind: string;
  description: string;
  display_order: string;
  team_ids: number[];
}

function emptyForm(seasonId: number | null): CompetitionFormState {
  return {
    id: null,
    season_id: seasonId === null ? "" : String(seasonId),
    name: "",
    slug: "",
    kind: "league",
    description: "",
    display_order: "0",
    team_ids: [],
  };
}

function formFromCompetition(
  competition: CompetitionWithTeams,
): CompetitionFormState {
  return {
    id: competition.id,
    season_id: String(competition.season_id),
    name: competition.name,
    slug: competition.slug,
    kind: competition.kind,
    description: competition.description ?? "",
    display_order: String(competition.display_order),
    team_ids: competition.team_ids,
  };
}

export function CompetitionsPage() {
  const load = React.useCallback(async () => {
    const [competitions, seasons, teams] = await Promise.all([
      adminApi.competitions.list(),
      adminApi.seasons.list(),
      adminApi.teams.list(),
    ]);
    return {
      competitions: competitions.competitions,
      seasons: seasons.seasons,
      teams: teams.teams,
    };
  }, []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const seasons = data?.seasons ?? [];
  const teams = data?.teams ?? [];
  const competitions = data?.competitions ?? [];
  const defaultSeasonId =
    seasons.find((season) => season.is_current === 1)?.id ??
    seasons[0]?.id ??
    null;
  const [form, setForm] = React.useState<CompetitionFormState>(() =>
    emptyForm(null),
  );
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (form.season_id === "" && defaultSeasonId !== null) {
      setForm((current) => ({
        ...current,
        season_id: String(defaultSeasonId),
      }));
    }
  }, [defaultSeasonId, form.season_id]);

  const update = <K extends keyof CompetitionFormState>(
    key: K,
    value: CompetitionFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const toggleTeam = (teamId: number, checked: boolean) => {
    setForm((current) => ({
      ...current,
      team_ids: checked
        ? [...new Set([...current.team_ids, teamId])]
        : current.team_ids.filter((id) => id !== teamId),
    }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        id: form.id ?? undefined,
        season_id: form.season_id,
        name: form.name,
        slug: form.slug,
        kind: form.kind,
        description: form.description,
        display_order: form.display_order,
        team_ids: form.team_ids,
      };
      if (form.id === null) {
        await adminApi.competitions.create(payload);
        setNotice("Competition created.");
      } else {
        await adminApi.competitions.update(payload);
        setNotice("Competition saved.");
      }
      setForm(emptyForm(defaultSeasonId));
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (competition: CompetitionWithTeams) => {
    if (
      !window.confirm(
        `Delete ${competition.name}? This also deletes its fixtures and box scores.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.competitions.delete(competition.id);
      if (form.id === competition.id) {
        setForm(emptyForm(defaultSeasonId));
      }
      setNotice("Competition deleted.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const seasonName = (seasonId: number): string =>
    seasons.find((season) => season.id === seasonId)?.name ??
    `Season ${seasonId}`;
  const teamName = (team: TeamDocument, teamId: number): string =>
    team.id === teamId ? team.name : `Team ${teamId}`;

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Competitions"
        description="Create divisions, cups, and friendlies and choose which teams enter each competition."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />

      <section
        className="llm-admin-card"
        aria-labelledby="competition-form-heading"
      >
        <h2 id="competition-form-heading">
          {form.id === null ? "Add competition" : "Edit competition"}
        </h2>
        {seasons.length === 0 ? (
          <p className="llm-admin-muted">
            Create a season before adding a competition.
          </p>
        ) : (
          <form className="llm-admin-form" onSubmit={handleSubmit}>
            <Field label="Season" htmlFor="competition-season">
              <select
                id="competition-season"
                value={form.season_id}
                onChange={(event) => update("season_id", event.target.value)}
              >
                {seasons.map((season: SeasonDocument) => (
                  <option key={season.id} value={season.id}>
                    {season.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Name" htmlFor="competition-name">
              <input
                id="competition-name"
                type="text"
                value={form.name}
                maxLength={120}
                required
                onChange={(event) => update("name", event.target.value)}
              />
            </Field>
            <Field
              label="URL slug"
              htmlFor="competition-slug"
              hint="Leave blank to generate from the name."
            >
              <input
                id="competition-slug"
                type="text"
                value={form.slug}
                onChange={(event) => update("slug", event.target.value)}
              />
            </Field>
            <Field label="Type" htmlFor="competition-kind">
              <select
                id="competition-kind"
                value={form.kind}
                onChange={(event) => update("kind", event.target.value)}
              >
                <option value="league">League</option>
                <option value="cup">Cup</option>
                <option value="friendly">Friendly</option>
              </select>
            </Field>
            <Field label="Display order" htmlFor="competition-order">
              <input
                id="competition-order"
                type="number"
                min={0}
                step={1}
                value={form.display_order}
                onChange={(event) =>
                  update("display_order", event.target.value)
                }
              />
            </Field>
            <Field label="Description" htmlFor="competition-description" wide>
              <textarea
                id="competition-description"
                value={form.description}
                onChange={(event) => update("description", event.target.value)}
              />
            </Field>

            <div className="llm-admin-checks">
              <fieldset>
                <legend>Teams entered</legend>
                {teams.length === 0 ? (
                  <p className="llm-admin-hint">
                    Create teams before assigning them to a competition.
                  </p>
                ) : (
                  <div className="llm-admin-check-grid">
                    {teams.map((team) => (
                      <label
                        key={team.id}
                        className="llm-admin-check"
                        htmlFor={`competition-team-${team.id}`}
                      >
                        <input
                          id={`competition-team-${team.id}`}
                          type="checkbox"
                          checked={form.team_ids.includes(team.id)}
                          onChange={(event) =>
                            toggleTeam(team.id, event.target.checked)
                          }
                        />
                        {team.name}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            </div>

            <FormActions
              busy={busy}
              editing={form.id !== null}
              onCancel={() => setForm(emptyForm(defaultSeasonId))}
            />
          </form>
        )}
      </section>

      <section
        className="llm-admin-card"
        aria-labelledby="competitions-list-heading"
      >
        <h2 id="competitions-list-heading">All competitions</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Competition</th>
                <th>Season</th>
                <th>Type</th>
                <th>Teams</th>
                <th>Order</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={6} />
              ) : competitions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="llm-admin-empty">
                    No competitions yet.
                  </td>
                </tr>
              ) : (
                competitions.map((competition) => (
                  <tr key={competition.id}>
                    <td>
                      <strong>{competition.name}</strong>
                      {competition.description ? (
                        <div className="llm-admin-muted">
                          {competition.description}
                        </div>
                      ) : null}
                    </td>
                    <td>{seasonName(competition.season_id)}</td>
                    <td>{competition.kind}</td>
                    <td>
                      {competition.team_ids.length === 0
                        ? "—"
                        : competition.team_ids
                            .map((id) => {
                              const team = teams.find(
                                (entry) => entry.id === id,
                              );
                              return team ? teamName(team, id) : `Team ${id}`;
                            })
                            .join(", ")}
                    </td>
                    <td className="llm-admin-numeric">
                      {competition.display_order}
                    </td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setForm(formFromCompetition(competition));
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
                          onClick={() => void handleDelete(competition)}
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
