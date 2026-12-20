import * as React from "react";
import { adminApi } from "./api";
import { MIGRATION_DATASETS } from "../importer/types";
import type { MigrationReport } from "../importer/types";
import { AdminPageHeader, ErrorBanner, SuccessBanner } from "./ui";

export function ImportPage() {
  const [files, setFiles] = React.useState<File[]>([]);
  const [dryRun, setDryRun] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{
    report: MigrationReport;
    formatted: string;
  } | null>(null);

  const run = async () => {
    if (files.length === 0) {
      setError("Choose one or more CSV files named after their dataset.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await adminApi.import.run(files, dryRun);
      setResult(response);
      setNotice(
        response.report.dryRun
          ? "Dry run complete. Review the report before applying."
          : response.report.ok
            ? "Import applied."
            : "Import finished with validation errors. Review the report.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Import"
        description="Upload a Lower League Manager CSV bundle to validate or migrate data into the plugin."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />
      <section className="llm-admin-card">
        <h2>CSV bundle import</h2>
        <p className="llm-admin-muted">
          Name each file after its dataset (for example <code>seasons.csv</code>
          , <code>teams.csv</code>, <code>players.csv</code>). Each file is
          limited to 1 MB and the whole upload to 8 MB. Run a dry run first,
          then uncheck dry run to apply. Re-running an unchanged bundle is
          idempotent.
        </p>
        <div className="llm-admin-field llm-admin-field-wide">
          <label htmlFor="llm-import-files">CSV files</label>
          <input
            id="llm-import-files"
            type="file"
            accept=".csv,text/csv"
            multiple
            onChange={(event) => {
              setFiles(Array.from(event.target.files ?? []));
              setResult(null);
            }}
          />
          <p className="llm-admin-hint">
            Supported datasets: {MIGRATION_DATASETS.join(", ")}.
          </p>
        </div>
        <label
          className="llm-admin-checkbox"
          htmlFor="llm-import-dry-run"
          style={{ display: "block", marginBottom: 12 }}
        >
          <input
            id="llm-import-dry-run"
            type="checkbox"
            checked={dryRun}
            onChange={(event) => setDryRun(event.target.checked)}
          />{" "}
          Validate only (dry run — do not write data or upload crests)
        </label>
        <div className="llm-admin-form-actions">
          <button
            className="llm-admin-button llm-admin-button-primary"
            type="button"
            disabled={busy}
            onClick={() => void run()}
          >
            {busy ? "Importing…" : dryRun ? "Run dry run" : "Apply import"}
          </button>
        </div>
        {result ? (
          <>
            <h3>Report</h3>
            <p
              className="llm-admin-muted"
              role={result.report.ok ? "status" : "alert"}
            >
              {result.report.totals.total} rows: {result.report.totals.imported}{" "}
              imported, {result.report.totals.updated} updated,{" "}
              {result.report.totals.unchanged} unchanged,{" "}
              {result.report.totals.skipped} skipped,{" "}
              {result.report.totals.warnings} warnings,{" "}
              {result.report.totals.errors} errors.
            </p>
            {result.report.issues.length > 0 ? (
              <div className="llm-admin-table-wrap">
                <table className="llm-admin-table">
                  <thead>
                    <tr>
                      <th>Level</th>
                      <th>Dataset</th>
                      <th>Row</th>
                      <th>Code</th>
                      <th>Message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.report.issues.slice(0, 200).map((issue, index) => (
                      <tr key={`${issue.dataset}-${issue.code}-${index}`}>
                        <td>{issue.level}</td>
                        <td>{issue.dataset}</td>
                        <td>{issue.row ?? "—"}</td>
                        <td>{issue.code}</td>
                        <td>{issue.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <details>
              <summary>Formatted report</summary>
              <pre style={{ whiteSpace: "pre-wrap" }}>{result.formatted}</pre>
            </details>
          </>
        ) : null}
      </section>
    </div>
  );
}
