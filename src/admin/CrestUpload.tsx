import * as React from "react";
import { adminApi } from "./api";

interface UploadedMedia {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
}

export function CrestUpload({
  onUploaded,
  label = "Upload crest image",
}: {
  onUploaded: (media: UploadedMedia) => void;
  label?: string;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const upload = async () => {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a PNG, JPEG, or WebP image first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await adminApi.media.upload(file);
      onUploaded(result.media);
      if (inputRef.current) inputRef.current.value = "";
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="llm-admin-field llm-admin-field-wide">
      <label htmlFor="crest-upload-file">{label}</label>
      <div className="llm-admin-cell-actions" style={{ alignItems: "center" }}>
        <input
          id="crest-upload-file"
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
        />
        <button
          className="llm-admin-button llm-admin-button-small"
          type="button"
          disabled={busy}
          onClick={() => void upload()}
        >
          {busy ? "Uploading…" : "Upload"}
        </button>
      </div>
      <p className="llm-admin-hint">
        PNG, JPEG, or WebP up to 1 MB and 2048 px per side. Uploads into the
        EmDash media library.
      </p>
      {error ? (
        <p className="llm-admin-banner llm-admin-banner-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
