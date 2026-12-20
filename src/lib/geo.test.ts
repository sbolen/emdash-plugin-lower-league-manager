import { describe, expect, it } from "vitest";
import {
  buildAddressSearchUrl,
  formatCoordinates,
  isValidLatitude,
  isValidLongitude,
  openStreetMapUrl,
  parseAddressSearchResponse,
  parseCoordinateInput,
  readVenueCoordinates,
} from "./geo";

describe("venue map geo helpers", () => {
  it("parses decimal coordinate input and rejects non-decimal values", () => {
    expect(parseCoordinateInput("39.7817")).toEqual({
      value: 39.7817,
      valid: true,
      empty: false,
    });
    expect(parseCoordinateInput(-89.6501)).toEqual({
      value: -89.6501,
      valid: true,
      empty: false,
    });
    expect(parseCoordinateInput("  ")).toEqual({
      value: null,
      valid: true,
      empty: true,
    });
    expect(parseCoordinateInput("39.78N")).toMatchObject({
      valid: false,
      value: null,
    });
    expect(parseCoordinateInput("0x10")).toMatchObject({ valid: false });
    expect(parseCoordinateInput(Number.NaN)).toMatchObject({ valid: false });
  });

  it("validates bounds and reads coordinate pairs", () => {
    expect(isValidLatitude(90)).toBe(true);
    expect(isValidLatitude(-90)).toBe(true);
    expect(isValidLatitude(90.1)).toBe(false);
    expect(isValidLongitude(180)).toBe(true);
    expect(isValidLongitude(-180.1)).toBe(false);
    expect(readVenueCoordinates(39.78, -89.65)).toEqual({
      latitude: 39.78,
      longitude: -89.65,
    });
    expect(readVenueCoordinates(null, -89.65)).toBeNull();
    expect(readVenueCoordinates(undefined, undefined)).toBeNull();
    expect(readVenueCoordinates(91, 0)).toBeNull();
  });

  it("formats coordinates and OpenStreetMap links", () => {
    expect(formatCoordinates(39.7817, -89.6501)).toBe("39.781700, -89.650100");
    expect(openStreetMapUrl(39.7817, -89.6501)).toBe(
      "https://www.openstreetmap.org/?mlat=39.781700&mlon=-89.650100#map=16/39.781700/-89.650100",
    );
  });

  it("builds and parses explicit address searches", () => {
    expect(buildAddressSearchUrl(" 5850 Eichelberger St ")).toBe(
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=5850+Eichelberger+St",
    );
    expect(
      parseAddressSearchResponse([
        {
          lat: "38.5808670",
          lon: "-90.2957539",
          display_name: "Bishop Dubourg High School, St. Louis, MO",
        },
      ]),
    ).toEqual({
      latitude: 38.580867,
      longitude: -90.2957539,
      displayName: "Bishop Dubourg High School, St. Louis, MO",
    });
    expect(parseAddressSearchResponse([])).toBeNull();
    expect(parseAddressSearchResponse([{ lat: "999", lon: "0" }])).toBeNull();
    expect(parseAddressSearchResponse(null)).toBeNull();
  });
});
