import * as React from "react";
import { adminApi } from "./api";
import { CrestUpload } from "./CrestUpload";
import {
  AdminPageHeader,
  ErrorBanner,
  Field,
  LoadingRow,
  SuccessBanner,
  useAdminResource,
} from "./ui";

export function BrandingPage() {
  const load = React.useCallback(() => adminApi.branding.get(), []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [url, setUrl] = React.useState("");
  const [mediaId, setMediaId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (data) {
      setUrl(data.branding.leagueCrestUrl ?? "");
      setMediaId(data.branding.leagueCrestMediaId ?? "");
    }
  }, [data]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.branding.update({
        leagueCrestUrl: url || null,
        leagueCrestMediaId: mediaId || null,
      });
      setNotice("League crest saved.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.branding.update({
        leagueCrestUrl: null,
        leagueCrestMediaId: null,
      });
      setUrl("");
      setMediaId("");
      setNotice("League crest cleared.");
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
        title="League Crest"
        description="Upload or select a league/club crest for your theme and public branding."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>League crest</h2>
        {loading ? (
          <table className="llm-admin-table">
            <tbody>
              <LoadingRow colSpan={1} />
            </tbody>
          </table>
        ) : (
          <form className="llm-admin-form" onSubmit={save}>
            <div className="llm-admin-field llm-admin-field-wide">
              {url ? (
                <img
                  className="llm-admin-crest"
                  src={url}
                  alt="League crest preview"
                  style={{
                    width: 96,
                    height: 96,
                    objectFit: "contain",
                    marginBottom: "0.5rem",
                  }}
                />
              ) : (
                <p className="llm-admin-muted">No league crest selected yet.</p>
              )}
            </div>
            <CrestUpload
              label="Upload league crest"
              onUploaded={(media) => {
                setUrl(media.url);
                setMediaId(media.id);
                setNotice(
                  "Crest uploaded — save to apply it as the league crest.",
                );
              }}
            />
            <Field label="Crest media URL" htmlFor="league-crest-url" wide>
              <input
                id="league-crest-url"
                type="text"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </Field>
            <Field label="Crest media ID" htmlFor="league-crest-id" wide>
              <input
                id="league-crest-id"
                type="text"
                value={mediaId}
                onChange={(event) => setMediaId(event.target.value)}
              />
            </Field>
            <div className="llm-admin-form-actions">
              <button
                className="llm-admin-button llm-admin-button-primary"
                type="submit"
                disabled={busy}
              >
                {busy ? "Saving…" : "Save league crest"}
              </button>
              <button
                className="llm-admin-button"
                type="button"
                disabled={busy || !url}
                onClick={() => void clear()}
              >
                Clear crest
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
