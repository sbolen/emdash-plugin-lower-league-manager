import * as React from "react";
import type { PlayerDocument } from "../storage/schema";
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

interface PlayerForm {
  id: number | null;
  first_name: string;
  last_name: string;
  display_name: string;
  slug: string;
  position: string;
  photo_url: string;
  photo_consent: boolean;
  bio: string;
  is_active: boolean;
}

const emptyForm = (): PlayerForm => ({
  id: null,
  first_name: "",
  last_name: "",
  display_name: "",
  slug: "",
  position: "",
  photo_url: "",
  photo_consent: false,
  bio: "",
  is_active: true,
});

const formFrom = (p: PlayerDocument): PlayerForm => ({
  id: p.id,
  first_name: p.first_name,
  last_name: p.last_name,
  display_name: p.display_name ?? "",
  slug: p.slug,
  position: p.position ?? "",
  photo_url: p.photo_url ?? "",
  photo_consent: p.photo_consent === 1,
  bio: p.bio ?? "",
  is_active: p.is_active === 1,
});

export function PlayersPage() {
  const load = React.useCallback(() => adminApi.players.list(), []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [form, setForm] = React.useState<PlayerForm>(emptyForm);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const players = data?.players ?? [];
  const update = <K extends keyof PlayerForm>(k: K, v: PlayerForm[K]) =>
    setForm((c) => ({ ...c, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = { ...form, id: form.id ?? undefined };
      if (form.id === null) {
        await adminApi.players.create(payload);
        setNotice("Player created.");
      } else {
        await adminApi.players.update(payload);
        setNotice("Player saved.");
      }
      setForm(emptyForm());
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: PlayerDocument) => {
    if (
      !window.confirm(
        `Delete ${p.first_name} ${p.last_name}? Roster entries and box scores will be removed.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.players.delete(p.id);
      if (form.id === p.id) setForm(emptyForm());
      setNotice("Player deleted.");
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
        title="Players"
        description="Player profiles, photo consent, active status, and public details."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>{form.id === null ? "Add player" : "Edit player"}</h2>
        <form className="llm-admin-form" onSubmit={submit}>
          <Field label="First name" htmlFor="player-first">
            <input
              id="player-first"
              type="text"
              value={form.first_name}
              required
              maxLength={80}
              onChange={(e) => update("first_name", e.target.value)}
            />
          </Field>
          <Field label="Last name" htmlFor="player-last">
            <input
              id="player-last"
              type="text"
              value={form.last_name}
              required
              maxLength={80}
              onChange={(e) => update("last_name", e.target.value)}
            />
          </Field>
          <Field label="Display name" htmlFor="player-display">
            <input
              id="player-display"
              type="text"
              value={form.display_name}
              onChange={(e) => update("display_name", e.target.value)}
            />
          </Field>
          <Field label="URL slug" htmlFor="player-slug">
            <input
              id="player-slug"
              type="text"
              value={form.slug}
              onChange={(e) => update("slug", e.target.value)}
            />
          </Field>
          <Field label="Position" htmlFor="player-position">
            <select
              id="player-position"
              value={form.position}
              onChange={(e) => update("position", e.target.value)}
            >
              <option value="">Not listed</option>
              <option value="GK">GK</option>
              <option value="DF">DF</option>
              <option value="MF">MF</option>
              <option value="FW">FW</option>
            </select>
          </Field>
          <Field label="Photo URL" htmlFor="player-photo" wide>
            <input
              id="player-photo"
              type="text"
              value={form.photo_url}
              onChange={(e) => update("photo_url", e.target.value)}
            />
          </Field>
          <div className="llm-admin-field">
            <span className="llm-admin-hint">Visibility</span>
            <label className="llm-admin-check">
              <input
                type="checkbox"
                checked={form.photo_consent}
                onChange={(e) => update("photo_consent", e.target.checked)}
              />{" "}
              Photo consent confirmed
            </label>
            <label className="llm-admin-check">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => update("is_active", e.target.checked)}
              />{" "}
              Active player
            </label>
          </div>
          <Field label="Bio" htmlFor="player-bio" wide>
            <textarea
              id="player-bio"
              value={form.bio}
              onChange={(e) => update("bio", e.target.value)}
            />
          </Field>
          <FormActions
            busy={busy}
            editing={form.id !== null}
            onCancel={() => setForm(emptyForm())}
          />
        </form>
      </section>
      <section className="llm-admin-card">
        <h2>All players</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Slug</th>
                <th>Position</th>
                <th>Status</th>
                <th>Photo</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={6} />
              ) : players.length === 0 ? (
                <tr>
                  <td colSpan={6} className="llm-admin-empty">
                    No players yet.
                  </td>
                </tr>
              ) : (
                players.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>
                        {p.display_name || `${p.first_name} ${p.last_name}`}
                      </strong>
                    </td>
                    <td>{p.slug}</td>
                    <td>{p.position ?? "—"}</td>
                    <td>{p.is_active === 1 ? "Active" : "Inactive"}</td>
                    <td>
                      {p.photo_url
                        ? p.photo_consent === 1
                          ? "Public"
                          : "Consent missing"
                        : "—"}
                    </td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setForm(formFrom(p));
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
                          onClick={() => void remove(p)}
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
