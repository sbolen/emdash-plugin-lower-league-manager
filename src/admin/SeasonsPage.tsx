import * as React from "react";
import { DEFAULT_TIEBREAKERS, TIEBREAKER_OPTIONS } from "../lib/validation";
import type { SeasonDocument } from "../storage/schema";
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

interface SeasonFormState {
  id: number | null;
  name: string;
  slug: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  points_win: string;
  points_draw: string;
  points_loss: string;
  tiebreakers: string[];
}

const TIEBREAKER_SLOTS = 6;

function padTiebreakers(values: string[]): string[] {
  return Array.from(
    { length: TIEBREAKER_SLOTS },
    (_, index) => values[index] ?? "",
  );
}

function emptyForm(): SeasonFormState {
  return {
    id: null,
    name: "",
    slug: "",
    start_date: "",
    end_date: "",
    is_current: false,
    points_win: "3",
    points_draw: "1",
    points_loss: "0",
    tiebreakers: padTiebreakers(DEFAULT_TIEBREAKERS),
  };
}

function formFromSeason(season: SeasonDocument): SeasonFormState {
  let tiebreakers: string[] = [];
  try {
    const parsed: unknown = JSON.parse(season.tiebreakers);
    if (Array.isArray(parsed)) {
      tiebreakers = parsed.filter(
        (entry): entry is string => typeof entry === "string",
      );
    }
  } catch {
    tiebreakers = [];
  }
  return {
    id: season.id,
    name: season.name,
    slug: season.slug,
    start_date: season.start_date ?? "",
    end_date: season.end_date ?? "",
    is_current: season.is_current === 1,
    points_win: String(season.points_win),
    points_draw: String(season.points_draw),
    points_loss: String(season.points_loss),
    tiebreakers: padTiebreakers(tiebreakers),
  };
}

export function SeasonsPage() {
  const load = React.useCallback(() => adminApi.seasons.list(), []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [form, setForm] = React.useState<SeasonFormState>(emptyForm);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  const seasons = data?.seasons ?? [];

  const update = <K extends keyof SeasonFormState>(
    key: K,
    value: SeasonFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const updateTiebreaker = (index: number, value: string) => {
    setForm((current) => {
      const next = padTiebreakers(current.tiebreakers);
      next[index] = value;
      return { ...current, tiebreakers: next };
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const tiebreakers = form.tiebreakers.filter(Boolean);
      const payload = {
        id: form.id ?? undefined,
        name: form.name,
        slug: form.slug,
        start_date: form.start_date,
        end_date: form.end_date,
        is_current: form.is_current,
        points_win: form.points_win,
        points_draw: form.points_draw,
        points_loss: form.points_loss,
        tiebreakers,
      };
      if (form.id === null) {
        await adminApi.seasons.create(payload);
        setNotice("Season created.");
      } else {
        await adminApi.seasons.update(payload);
        setNotice("Season saved.");
      }
      setForm(emptyForm());
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (season: SeasonDocument) => {
    if (
      !window.confirm(
        `Delete ${season.name}? This also deletes its competitions, fixtures, and box scores.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.seasons.delete(season.id);
      if (form.id === season.id) {
        setForm(emptyForm());
      }
      setNotice("Season deleted.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const tiebreakerValue = (index: number): string =>
    form.tiebreakers[index] ?? DEFAULT_TIEBREAKERS[index] ?? "";

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Seasons"
        description="Manage playing years, scoring values, tiebreakers, and the current season."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />

      <section className="llm-admin-card" aria-labelledby="season-form-heading">
        <h2 id="season-form-heading">
          {form.id === null ? "Add season" : "Edit season"}
        </h2>
        <form className="llm-admin-form" onSubmit={handleSubmit}>
          <Field label="Name" htmlFor="season-name">
            <input
              id="season-name"
              type="text"
              value={form.name}
              maxLength={120}
              required
              onChange={(event) => update("name", event.target.value)}
            />
          </Field>
          <Field
            label="URL slug"
            htmlFor="season-slug"
            hint="Leave blank to generate from the name."
          >
            <input
              id="season-slug"
              type="text"
              value={form.slug}
              onChange={(event) => update("slug", event.target.value)}
            />
          </Field>
          <Field label="Start date" htmlFor="season-start">
            <input
              id="season-start"
              type="date"
              value={form.start_date}
              onChange={(event) => update("start_date", event.target.value)}
            />
          </Field>
          <Field label="End date" htmlFor="season-end">
            <input
              id="season-end"
              type="date"
              value={form.end_date}
              onChange={(event) => update("end_date", event.target.value)}
            />
          </Field>
          <Field label="Points for a win" htmlFor="season-points-win">
            <input
              id="season-points-win"
              type="number"
              min={0}
              step={1}
              value={form.points_win}
              onChange={(event) => update("points_win", event.target.value)}
            />
          </Field>
          <Field label="Points for a draw" htmlFor="season-points-draw">
            <input
              id="season-points-draw"
              type="number"
              min={0}
              step={1}
              value={form.points_draw}
              onChange={(event) => update("points_draw", event.target.value)}
            />
          </Field>
          <Field label="Points for a loss" htmlFor="season-points-loss">
            <input
              id="season-points-loss"
              type="number"
              min={0}
              step={1}
              value={form.points_loss}
              onChange={(event) => update("points_loss", event.target.value)}
            />
          </Field>
          <div className="llm-admin-field">
            <span
              className="llm-admin-hint"
              style={{ fontWeight: 650, color: "inherit" }}
            >
              Status
            </span>
            <label className="llm-admin-check" htmlFor="season-current">
              <input
                id="season-current"
                type="checkbox"
                checked={form.is_current}
                onChange={(event) => update("is_current", event.target.checked)}
              />
              Current season
            </label>
          </div>

          <fieldset className="llm-admin-checks">
            <legend>Tiebreakers (applied in order after points)</legend>
            <div className="llm-admin-form">
              {Array.from({ length: TIEBREAKER_SLOTS }, (_, index) => {
                const value = tiebreakerValue(index);
                return (
                  <Field
                    key={index}
                    label={`Tiebreaker ${index + 1}`}
                    htmlFor={`season-tiebreaker-${index + 1}`}
                  >
                    <select
                      id={`season-tiebreaker-${index + 1}`}
                      value={value}
                      onChange={(event) =>
                        updateTiebreaker(index, event.target.value)
                      }
                    >
                      <option value="">None</option>
                      {TIEBREAKER_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                );
              })}
            </div>
          </fieldset>

          <FormActions
            busy={busy}
            editing={form.id !== null}
            onCancel={() => setForm(emptyForm())}
          />
        </form>
      </section>

      <section
        className="llm-admin-card"
        aria-labelledby="seasons-list-heading"
      >
        <h2 id="seasons-list-heading">All seasons</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Season</th>
                <th>Slug</th>
                <th>Dates</th>
                <th>Scoring</th>
                <th>Tiebreakers</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={6} />
              ) : seasons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="llm-admin-empty">
                    No seasons yet. Add the first season above.
                  </td>
                </tr>
              ) : (
                seasons.map((season) => (
                  <tr key={season.id}>
                    <td>
                      <strong>{season.name}</strong>{" "}
                      {season.is_current === 1 ? (
                        <span className="llm-admin-badge llm-admin-badge-accent">
                          Current
                        </span>
                      ) : null}
                    </td>
                    <td>{season.slug}</td>
                    <td className="llm-admin-muted">
                      {season.start_date ?? "—"} to {season.end_date ?? "—"}
                    </td>
                    <td>
                      {season.points_win}/{season.points_draw}/
                      {season.points_loss}
                    </td>
                    <td className="llm-admin-muted">{season.tiebreakers}</td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setForm(formFromSeason(season));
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
                          onClick={() => void handleDelete(season)}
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
