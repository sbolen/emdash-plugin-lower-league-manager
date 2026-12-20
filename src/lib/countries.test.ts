import { describe, expect, it } from "vitest";
import {
  COUNTRIES,
  countryFlag,
  getCountryFlag,
  getCountryName,
  isValidCountryCode,
  resolveCountryCode,
} from "./countries";

describe("country reference data", () => {
  it("builds flag emoji for countries and UK home nations", () => {
    expect(countryFlag("US")).toBe("🇺🇸");
    expect(countryFlag("br")).toBe("🇧🇷");
    expect(countryFlag("GB-ENG")).toBe("🏴󠁧󠁢󠁥󠁮󠁧󠁿");
    expect(countryFlag("GB-SCT")).toBe("🏴󠁧󠁢󠁳󠁣󠁴󠁿");
    expect(countryFlag("GB-WLS")).toBe("🏴󠁧󠁢󠁷󠁬󠁳󠁿");
    expect(countryFlag("GB-NIR")).toBe("🏴󠁧󠁢󠁮󠁩󠁲󠁿");
    expect(countryFlag("not-a-code")).toBe("");
  });

  it("resolves country names and validates codes", () => {
    expect(getCountryName("US")).toBe("United States");
    expect(getCountryFlag("US")).toBe("🇺🇸");
    expect(isValidCountryCode("gb-eng")).toBe(true);
    expect(isValidCountryCode("ZZ")).toBe(false);
    expect(resolveCountryCode("united states")).toBe("US");
    expect(resolveCountryCode("gb-eng")).toBe("GB-ENG");
    expect(resolveCountryCode("Atlantis")).toBe("Atlantis");
    expect(
      COUNTRIES.some(
        (country) => country.code === "GB-SCT" && country.name === "Scotland",
      ),
    ).toBe(true);
  });
});
