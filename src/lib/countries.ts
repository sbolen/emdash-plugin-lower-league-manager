/**
 * Country and home-nation reference data for player nationalities.
 *
 * Nationalities are stored as ISO 3166-1 alpha-2 codes, plus the four UK home
 * nations (GB-ENG, GB-SCT, GB-WLS, GB-NIR) which are common in football and
 * have their own flag emoji sequences. Display names come from Intl.DisplayNames
 * so the list stays in sync with the runtime's English region names.
 */

export interface Country {
  code: string;
  name: string;
  flag: string;
}

const REGION_CODES = [
  "AD",
  "AE",
  "AF",
  "AG",
  "AI",
  "AL",
  "AM",
  "AO",
  "AQ",
  "AR",
  "AS",
  "AT",
  "AU",
  "AW",
  "AX",
  "AZ",
  "BA",
  "BB",
  "BD",
  "BE",
  "BF",
  "BG",
  "BH",
  "BI",
  "BJ",
  "BL",
  "BM",
  "BN",
  "BO",
  "BQ",
  "BR",
  "BS",
  "BT",
  "BV",
  "BW",
  "BY",
  "BZ",
  "CA",
  "CC",
  "CD",
  "CF",
  "CG",
  "CH",
  "CI",
  "CK",
  "CL",
  "CM",
  "CN",
  "CO",
  "CR",
  "CU",
  "CV",
  "CW",
  "CX",
  "CY",
  "CZ",
  "DE",
  "DJ",
  "DK",
  "DM",
  "DO",
  "DZ",
  "EC",
  "EE",
  "EG",
  "EH",
  "ER",
  "ES",
  "ET",
  "FI",
  "FJ",
  "FK",
  "FM",
  "FO",
  "FR",
  "GA",
  "GB",
  "GD",
  "GE",
  "GF",
  "GG",
  "GH",
  "GI",
  "GL",
  "GM",
  "GN",
  "GP",
  "GQ",
  "GR",
  "GS",
  "GT",
  "GU",
  "GW",
  "GY",
  "HK",
  "HM",
  "HN",
  "HR",
  "HT",
  "HU",
  "ID",
  "IE",
  "IL",
  "IM",
  "IN",
  "IO",
  "IQ",
  "IR",
  "IS",
  "IT",
  "JE",
  "JM",
  "JO",
  "JP",
  "KE",
  "KG",
  "KH",
  "KI",
  "KM",
  "KN",
  "KP",
  "KR",
  "KW",
  "KY",
  "KZ",
  "LA",
  "LB",
  "LC",
  "LI",
  "LK",
  "LR",
  "LS",
  "LT",
  "LU",
  "LV",
  "LY",
  "MA",
  "MC",
  "MD",
  "ME",
  "MF",
  "MG",
  "MH",
  "MK",
  "ML",
  "MM",
  "MN",
  "MO",
  "MP",
  "MQ",
  "MR",
  "MS",
  "MT",
  "MU",
  "MV",
  "MW",
  "MX",
  "MY",
  "MZ",
  "NA",
  "NC",
  "NE",
  "NF",
  "NG",
  "NI",
  "NL",
  "NO",
  "NP",
  "NR",
  "NU",
  "NZ",
  "OM",
  "PA",
  "PE",
  "PF",
  "PG",
  "PH",
  "PK",
  "PL",
  "PM",
  "PN",
  "PR",
  "PS",
  "PT",
  "PW",
  "PY",
  "QA",
  "RE",
  "RO",
  "RS",
  "RU",
  "RW",
  "SA",
  "SB",
  "SC",
  "SD",
  "SE",
  "SG",
  "SH",
  "SI",
  "SJ",
  "SK",
  "SL",
  "SM",
  "SN",
  "SO",
  "SR",
  "SS",
  "ST",
  "SV",
  "SX",
  "SY",
  "SZ",
  "TC",
  "TD",
  "TF",
  "TG",
  "TH",
  "TJ",
  "TK",
  "TL",
  "TM",
  "TN",
  "TO",
  "TR",
  "TT",
  "TV",
  "TW",
  "TZ",
  "UA",
  "UG",
  "UM",
  "US",
  "UY",
  "UZ",
  "VA",
  "VC",
  "VE",
  "VG",
  "VI",
  "VN",
  "VU",
  "WF",
  "WS",
  "XK",
  "YE",
  "YT",
  "ZA",
  "ZM",
  "ZW",
] as const;

const HOME_NATIONS: Array<{ code: string; name: string }> = [
  { code: "GB-ENG", name: "England" },
  { code: "GB-SCT", name: "Scotland" },
  { code: "GB-WLS", name: "Wales" },
  { code: "GB-NIR", name: "Northern Ireland" },
];

const regionDisplayNames = new Intl.DisplayNames(["en"], { type: "region" });

const REGIONAL_INDICATOR_A = 0x1f1e6;
const TAG_LETTER_A = 0xe0061;
const TAG_CANCEL = 0xe007f;

/** Returns the flag emoji for an ISO alpha-2 country code or UK home nation code. */
export function countryFlag(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(normalized)) {
    let flag = "";
    for (const character of normalized) {
      flag += String.fromCodePoint(
        REGIONAL_INDICATOR_A + character.charCodeAt(0) - "A".charCodeAt(0),
      );
    }
    return flag;
  }
  if (/^GB-(ENG|SCT|WLS|NIR)$/.test(normalized)) {
    let flag = "\u{1f3f4}";
    for (const character of `gb${normalized.slice(3).toLowerCase()}`) {
      flag += String.fromCodePoint(
        TAG_LETTER_A + character.charCodeAt(0) - "a".charCodeAt(0),
      );
    }
    return `${flag}${String.fromCodePoint(TAG_CANCEL)}`;
  }
  return "";
}

function regionName(code: string): string {
  try {
    return regionDisplayNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export const COUNTRIES: Country[] = [
  ...REGION_CODES.map((code) => ({ code, name: regionName(code) })),
  ...HOME_NATIONS,
]
  .map(({ code, name }) => ({ code, name, flag: countryFlag(code) }))
  .sort((left, right) => left.name.localeCompare(right.name, "en"));

const COUNTRY_BY_CODE = new Map(
  COUNTRIES.map((country) => [country.code, country]),
);
const COUNTRY_BY_NAME = new Map(
  COUNTRIES.map((country) => [country.name.toLowerCase(), country.code]),
);

export function getCountry(code: string | null | undefined): Country | null {
  if (!code) {
    return null;
  }
  return COUNTRY_BY_CODE.get(code.toUpperCase()) ?? null;
}

/** Accepts either a stored country code or a country name typed into the typeahead. */
export function resolveCountryCode(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  const upper = trimmed.toUpperCase();
  if (COUNTRY_BY_CODE.has(upper)) {
    return upper;
  }
  return COUNTRY_BY_NAME.get(trimmed.toLowerCase()) ?? trimmed;
}

export function getCountryName(code: string | null | undefined): string {
  if (!code) {
    return "";
  }
  return getCountry(code)?.name ?? code;
}

export function getCountryFlag(code: string | null | undefined): string {
  if (!code) {
    return "";
  }
  return getCountry(code)?.flag ?? "";
}

export function isValidCountryCode(code: string): boolean {
  return COUNTRY_BY_CODE.has(code.toUpperCase());
}
