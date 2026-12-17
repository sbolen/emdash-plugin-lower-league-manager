import { pluginResponse, type PluginResponse } from "emdash/plugin";

/**
 * Raw plugin route JSON response. Raw responses let the plugin preserve the
 * Lower League Manager public API contract instead of EmDash's standard
 * `{ success, data }` envelope.
 */
export function rawJsonResponse(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
): PluginResponse {
  return pluginResponse({
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...headers,
    },
    body: { kind: "text", value: JSON.stringify(data) },
  });
}

export function rawTextResponse(
  body: string,
  status = 200,
  headers: Record<string, string> = {},
): PluginResponse {
  return pluginResponse({
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...headers,
    },
    body: { kind: "text", value: body },
  });
}

export function rawCsvResponse(
  csv: string,
  filename: string,
  status = 200,
): PluginResponse {
  return pluginResponse({
    status,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename.replaceAll('"', "")}"`,
    },
    body: { kind: "text", value: csv },
  });
}

export function rawCalendarResponse(
  ics: string,
  filename = "lower-league-manager-fixtures.ics",
  status = 200,
): PluginResponse {
  return pluginResponse({
    status,
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `inline; filename="${filename.replaceAll('"', "")}"`,
    },
    body: { kind: "text", value: ics },
  });
}
