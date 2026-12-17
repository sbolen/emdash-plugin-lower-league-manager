import * as React from "react";

export function useAdminResource<T>(load: () => Promise<T>) {
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const reload = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await load();
      setData(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [load]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload, setError };
}

export function AdminPageHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <header className="llm-admin-header">
      <h1>{title}</h1>
      {description ? <p>{description}</p> : null}
    </header>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <div className="llm-admin-banner llm-admin-banner-error" role="alert">
      {message}
    </div>
  );
}

export function SuccessBanner({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <div className="llm-admin-banner llm-admin-banner-success" role="status">
      {message}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
  wide = false,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={
        wide ? "llm-admin-field llm-admin-field-wide" : "llm-admin-field"
      }
    >
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <p className="llm-admin-hint">{hint}</p> : null}
    </div>
  );
}

export function FormActions({
  busy,
  editing,
  submitLabel,
  onCancel,
}: {
  busy: boolean;
  editing: boolean;
  submitLabel?: string;
  onCancel: () => void;
}) {
  return (
    <div className="llm-admin-form-actions">
      <button
        className="llm-admin-button llm-admin-button-primary"
        type="submit"
        disabled={busy}
      >
        {busy
          ? "Saving…"
          : (submitLabel ?? (editing ? "Save changes" : "Create"))}
      </button>
      {editing ? (
        <button
          className="llm-admin-button"
          type="button"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel edit
        </button>
      ) : null}
    </div>
  );
}

export function LoadingRow({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="llm-admin-empty">
        Loading…
      </td>
    </tr>
  );
}
