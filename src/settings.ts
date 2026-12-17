import type { SettingField, SettingsAccess } from "emdash";

export interface ResolvedPluginSettings {
  defaultSeasonSlug: string | null;
  defaultCompetitionSlug: string | null;
  liveRefreshSeconds: number;
  leagueCrestUrl: string | null;
  leagueCrestMediaId: string | null;
}

export const DEFAULT_PLUGIN_SETTINGS: ResolvedPluginSettings = {
  defaultSeasonSlug: null,
  defaultCompetitionSlug: null,
  liveRefreshSeconds: 12,
  leagueCrestUrl: null,
  leagueCrestMediaId: null,
};

export const SETTINGS_SCHEMA: Record<string, SettingField> = {
  defaultSeasonSlug: {
    type: "string",
    label: "Default season slug",
    description:
      "Season slug shown when no season is selected. Leave blank to use the current or most recent season.",
  },
  defaultCompetitionSlug: {
    type: "string",
    label: "Default competition slug",
    description:
      "Competition slug shown when no competition is selected. Leave blank to use the first league or competition.",
  },
  liveRefreshSeconds: {
    type: "number",
    label: "Live refresh interval (seconds)",
    description:
      "How often public live match pages poll for score and timeline updates.",
    default: DEFAULT_PLUGIN_SETTINGS.liveRefreshSeconds,
    min: 5,
    max: 120,
  },
  leagueCrestUrl: {
    type: "string",
    label: "League crest URL",
    description: "Optional league crest or league logo media URL.",
  },
  leagueCrestMediaId: {
    type: "string",
    label: "League crest media ID",
    description: "Optional EmDash media-library item ID for the league crest.",
  },
};

function cleanSlug(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolvePluginSettings(
  values: Record<string, unknown>,
): ResolvedPluginSettings {
  const parsedRefresh = Number(values.liveRefreshSeconds);
  return {
    defaultSeasonSlug: cleanSlug(values.defaultSeasonSlug),
    defaultCompetitionSlug: cleanSlug(values.defaultCompetitionSlug),
    liveRefreshSeconds:
      Number.isFinite(parsedRefresh) &&
      parsedRefresh >= 5 &&
      parsedRefresh <= 120
        ? Math.round(parsedRefresh)
        : DEFAULT_PLUGIN_SETTINGS.liveRefreshSeconds,
    leagueCrestUrl: cleanSlug(values.leagueCrestUrl),
    leagueCrestMediaId: cleanSlug(values.leagueCrestMediaId),
  };
}

export async function readPluginSettings(
  settings: SettingsAccess | undefined,
): Promise<ResolvedPluginSettings> {
  if (!settings) {
    return { ...DEFAULT_PLUGIN_SETTINGS };
  }
  const [
    defaultSeasonSlug,
    defaultCompetitionSlug,
    liveRefreshSeconds,
    leagueCrestUrl,
    leagueCrestMediaId,
  ] = await Promise.all([
    settings.get<unknown>("defaultSeasonSlug"),
    settings.get<unknown>("defaultCompetitionSlug"),
    settings.get<unknown>("liveRefreshSeconds"),
    settings.get<unknown>("leagueCrestUrl"),
    settings.get<unknown>("leagueCrestMediaId"),
  ]);
  return resolvePluginSettings({
    defaultSeasonSlug,
    defaultCompetitionSlug,
    liveRefreshSeconds,
    leagueCrestUrl,
    leagueCrestMediaId,
  });
}
