import * as React from "react";
import type { TeamDocument, VenueDocument } from "../storage/schema";
import { adminApi } from "./api";
import { CrestUpload } from "./CrestUpload";
import {
  AdminPageHeader,
  ErrorBanner,
  Field,
  FormActions,
  LoadingRow,
  SuccessBanner,
  useAdminResource,
} from "./ui";

interface TeamFormState {
  id: number | null;
  name: string;
  slug: string;
  short_name: string;
  home_venue_id: string;
  notes: string;
  crest_url: string;
  crest_media_id: string;
}

function emptyForm(): TeamFormState {
  return {
    id: null,
    name: "",
    slug: "",
    short_name: "",
    home_venue_id: "",
    notes: "",
    crest_url: "",
    crest_media_id: "",
  };
}

function formFromTeam(team: TeamDocument): TeamFormState {
  return {
    id: team.id,
    name: team.name,
    slug: team.slug,
    short_name: team.short_name ?? "",
    home_venue_id:
      team.home_venue_id === null ? "" : String(team.home_venue_id),
    notes: team.notes ?? "",
    crest_url: team.crest_url ?? "",
    crest_media_id: team.crest_media_id ?? "",
  };
}

export function TeamsPage() {
  const load = React.useCallback(async () => {
    const [teams, venues, media] = await Promise.all([
      adminApi.teams.list(),
      adminApi.venues.list(),
      adminApi.media.list(),
    ]);
    return { teams: teams.teams, venues: venues.venues, media: media.media };
  }, []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [form, setForm] = React.useState<TeamFormState>(emptyForm);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const teams = data?.teams ?? [];
  const venues = data?.venues ?? [];
  const media = (data?.media ?? []).filter((item) =>
    item.mimeType.startsWith("image/"),
  );

  const update = <K extends keyof TeamFormState>(
    key: K,
    value: TeamFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        ...form,
        id: form.id ?? undefined,
        home_venue_id: form.home_venue_id || null,
        crest_url: form.crest_url,
        crest_media_id: form.crest_media_id,
      };
      if (form.id === null) {
        await adminApi.teams.create(payload);
        setNotice("Team created.");
      } else {
        await adminApi.teams.update(payload);
        setNotice("Team saved.");
      }
      setForm(emptyForm());
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (team: TeamDocument) => {
    if (!window.confirm(`Delete ${team.name}?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.teams.delete(team.id);
      if (form.id === team.id) {
        setForm(emptyForm());
      }
      setNotice("Team deleted.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const venueName = (venueId: number | null): string =>
    venueId === null
      ? "—"
      : (venues.find((venue: VenueDocument) => venue.id === venueId)?.name ??
        `Venue ${venueId}`);

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Teams"
        description="Add the club's teams and division opponents, assign home venues, and set crest images."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />

      <section className="llm-admin-card" aria-labelledby="team-form-heading">
        <h2 id="team-form-heading">
          {form.id === null ? "Add team" : "Edit team"}
        </h2>
        <form className="llm-admin-form" onSubmit={handleSubmit}>
          <Field label="Name" htmlFor="team-name">
            <input
              id="team-name"
              type="text"
              value={form.name}
              maxLength={120}
              required
              onChange={(event) => update("name", event.target.value)}
            />
          </Field>
          <Field
            label="URL slug"
            htmlFor="team-slug"
            hint="Leave blank to generate from the name."
          >
            <input
              id="team-slug"
              type="text"
              value={form.slug}
              onChange={(event) => update("slug", event.target.value)}
            />
          </Field>
          <Field
            label="Short name"
            htmlFor="team-short-name"
            hint="Up to 12 characters, e.g. RIV."
          >
            <input
              id="team-short-name"
              type="text"
              value={form.short_name}
              maxLength={12}
              onChange={(event) => update("short_name", event.target.value)}
            />
          </Field>
          <Field label="Home venue" htmlFor="team-venue">
            <select
              id="team-venue"
              value={form.home_venue_id}
              onChange={(event) => update("home_venue_id", event.target.value)}
            >
              <option value="">No home venue</option>
              {venues.map((venue) => (
                <option key={venue.id} value={venue.id}>
                  {venue.name}
                </option>
              ))}
            </select>
          </Field>
          <CrestUpload
            label="Upload team crest"
            onUploaded={(media) => {
              setForm((current) => ({
                ...current,
                crest_media_id: media.id,
                crest_url: media.url,
              }));
              setNotice("Crest uploaded — save the team to apply it.");
            }}
          />
          {form.crest_url ? (
            <div className="llm-admin-field llm-admin-field-wide">
              <img
                className="llm-admin-crest"
                src={form.crest_url}
                alt="Team crest preview"
                style={{ width: 64, height: 64, objectFit: "contain" }}
              />
            </div>
          ) : null}
          <Field
            label="Choose crest from media library"
            htmlFor="team-crest-picker"
            hint="Selecting an image fills the crest URL and media ID below."
          >
            <select
              id="team-crest-picker"
              value={form.crest_media_id}
              onChange={(event) => {
                const item = media.find(
                  (entry) => entry.id === event.target.value,
                );
                setForm((current) => ({
                  ...current,
                  crest_media_id: item?.id ?? "",
                  crest_url: item?.url ?? "",
                }));
              }}
            >
              <option value="">Custom URL / no media item</option>
              {media.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.filename}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Crest media URL"
            htmlFor="team-crest-url"
            hint="Use an EmDash media URL (or a site-relative path) for the team crest."
            wide
          >
            <input
              id="team-crest-url"
              type="text"
              value={form.crest_url}
              onChange={(event) => update("crest_url", event.target.value)}
            />
          </Field>
          <Field label="Crest media ID" htmlFor="team-crest-media-id" wide>
            <input
              id="team-crest-media-id"
              type="text"
              value={form.crest_media_id}
              onChange={(event) => update("crest_media_id", event.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor="team-notes" wide>
            <textarea
              id="team-notes"
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </Field>
          <FormActions
            busy={busy}
            editing={form.id !== null}
            onCancel={() => setForm(emptyForm())}
          />
        </form>
      </section>

      <section className="llm-admin-card" aria-labelledby="teams-list-heading">
        <h2 id="teams-list-heading">All teams</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Team</th>
                <th>Slug</th>
                <th>Short name</th>
                <th>Home venue</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={5} />
              ) : teams.length === 0 ? (
                <tr>
                  <td colSpan={5} className="llm-admin-empty">
                    No teams yet.
                  </td>
                </tr>
              ) : (
                teams.map((team) => (
                  <tr key={team.id}>
                    <td>
                      <span
                        className="llm-admin-cell-actions"
                        style={{ alignItems: "center" }}
                      >
                        {team.crest_url ? (
                          <img
                            className="llm-admin-crest"
                            src={team.crest_url}
                            alt=""
                          />
                        ) : null}
                        <strong>{team.name}</strong>
                      </span>
                    </td>
                    <td>{team.slug}</td>
                    <td>{team.short_name ?? "—"}</td>
                    <td>{venueName(team.home_venue_id)}</td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setForm(formFromTeam(team));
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
                          onClick={() => void handleDelete(team)}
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
