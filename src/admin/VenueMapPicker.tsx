import * as React from "react";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import {
  buildAddressSearchUrl,
  isValidLatitude,
  isValidLongitude,
  parseAddressSearchResponse,
  parseCoordinateInput,
  VENUE_MAP_DEFAULT_CENTER,
  VENUE_MAP_DEFAULT_ZOOM,
  VENUE_MAP_PICKER_ZOOM,
  VENUE_MAP_STYLE_URL,
} from "../lib/geo";

interface VenueMapPickerProps {
  latitude: string;
  longitude: string;
  onChange: (latitude: string, longitude: string) => void;
}

function parsedCoordinates(
  latitude: string,
  longitude: string,
): { latitude: number; longitude: number } | null {
  const lat = parseCoordinateInput(latitude);
  const lon = parseCoordinateInput(longitude);
  if (
    !lat.valid ||
    !lon.valid ||
    lat.value === null ||
    lon.value === null ||
    !isValidLatitude(lat.value) ||
    !isValidLongitude(lon.value)
  ) {
    return null;
  }
  return { latitude: lat.value, longitude: lon.value };
}

export function VenueMapPicker({
  latitude,
  longitude,
  onChange,
}: VenueMapPickerProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<MapLibreMap | null>(null);
  const markerRef = React.useRef<MapLibreMarker | null>(null);
  const moduleRef = React.useRef<typeof import("maplibre-gl") | null>(null);
  const cleanupRef = React.useRef<(() => void) | null>(null);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const parsed = React.useMemo(
    () => parsedCoordinates(latitude, longitude),
    [latitude, longitude],
  );
  const parsedRef = React.useRef(parsed);
  parsedRef.current = parsed;
  const mountedRef = React.useRef(true);
  const [mapError, setMapError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [searchMatch, setSearchMatch] = React.useState<string | null>(null);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const ensureMarker = React.useCallback(
    (
      maplibregl: typeof import("maplibre-gl"),
      map: MapLibreMap,
      lng: number,
      lat: number,
    ) => {
      let marker = markerRef.current;
      if (!marker) {
        marker = new maplibregl.Marker({
          draggable: true,
          color: "#12613a",
        });
        marker.on("dragend", () => {
          const position = markerRef.current?.getLngLat();
          if (position) {
            onChangeRef.current(
              position.lat.toFixed(6),
              position.lng.toFixed(6),
            );
          }
        });
        markerRef.current = marker;
      }
      marker.setLngLat([lng, lat]).addTo(map);
    },
    [],
  );

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    void import("maplibre-gl")
      .then((maplibregl) => {
        if (cancelled || !containerRef.current) return;
        moduleRef.current = maplibregl;
        const initial = parsedRef.current;
        try {
          const map = new maplibregl.Map({
            container: containerRef.current,
            style: VENUE_MAP_STYLE_URL,
            center: initial
              ? [initial.longitude, initial.latitude]
              : VENUE_MAP_DEFAULT_CENTER,
            zoom: initial ? VENUE_MAP_PICKER_ZOOM : VENUE_MAP_DEFAULT_ZOOM,
          });
          mapRef.current = map;
          map.addControl(
            new maplibregl.NavigationControl({ showCompass: false }),
            "top-right",
          );
          map.on("click", (event) => {
            onChangeRef.current(
              event.lngLat.lat.toFixed(6),
              event.lngLat.lng.toFixed(6),
            );
          });
          if (initial) {
            ensureMarker(maplibregl, map, initial.longitude, initial.latitude);
          }
          cleanupRef.current = () => {
            markerRef.current?.remove();
            markerRef.current = null;
            map.remove();
            mapRef.current = null;
            moduleRef.current = null;
          };
        } catch {
          if (!cancelled) {
            setMapError(
              "Interactive map could not be loaded in this browser. Enter coordinates manually.",
            );
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMapError(
            "Interactive map could not be loaded. Enter coordinates manually.",
          );
        }
      });

    return () => {
      cancelled = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [ensureMarker]);

  React.useEffect(() => {
    const map = mapRef.current;
    const maplibregl = moduleRef.current;
    if (!map || !maplibregl) return;
    if (!parsed) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    ensureMarker(maplibregl, map, parsed.longitude, parsed.latitude);
  }, [parsed, ensureMarker]);

  const searchAddress = async () => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchError("Enter an address or place name to search.");
      return;
    }
    setSearching(true);
    setSearchError(null);
    setSearchMatch(null);
    try {
      const response = await fetch(buildAddressSearchUrl(query), {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`Address search failed (${response.status})`);
      }
      const payload: unknown = await response.json();
      const result = parseAddressSearchResponse(payload);
      if (!mountedRef.current) return;
      if (!result) {
        setSearchError(
          "No matching address found. Try a more specific address.",
        );
        return;
      }
      const latitudeValue = result.latitude.toFixed(6);
      const longitudeValue = result.longitude.toFixed(6);
      onChange(latitudeValue, longitudeValue);
      const map = mapRef.current;
      if (map) {
        map.jumpTo({
          center: [result.longitude, result.latitude],
          zoom: VENUE_MAP_PICKER_ZOOM,
        });
      }
      setSearchMatch(result.displayName || "Address matched.");
    } catch {
      if (!mountedRef.current) return;
      setSearchError(
        "Address search is unavailable right now. Enter latitude and longitude manually or try again.",
      );
    } finally {
      if (mountedRef.current) setSearching(false);
    }
  };

  return (
    <div className="llm-admin-field llm-admin-field-wide">
      <div className="llm-admin-map-header">
        <span className="llm-admin-field-label">Map location</span>
        <button
          className="llm-admin-button llm-admin-button-small"
          type="button"
          disabled={!parsed}
          onClick={() => {
            onChange("", "");
            setSearchMatch(null);
          }}
        >
          Clear location
        </button>
      </div>
      <div className="llm-admin-map-search">
        <label className="llm-admin-sr-only" htmlFor="venue-address-search">
          Search address on map
        </label>
        <input
          id="venue-address-search"
          type="text"
          value={searchQuery}
          placeholder="Search address or place, e.g. 5850 Eichelberger St"
          disabled={searching}
          onChange={(event) => setSearchQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void searchAddress();
            }
          }}
        />
        <button
          className="llm-admin-button llm-admin-button-small"
          type="button"
          disabled={searching || searchQuery.trim().length === 0}
          onClick={() => void searchAddress()}
        >
          {searching ? "Searching…" : "Find address"}
        </button>
      </div>
      <p className="llm-admin-hint">
        Search the address to center the map and place the marker, then zoom in
        and drag or click to fine-tune. You can also enter latitude and
        longitude manually; coordinates are stored to 6 decimal places. Maps use
        OpenFreeMap and OpenStreetMap data; address search uses OpenStreetMap
        Nominatim.
      </p>
      {searchError ? (
        <p className="llm-admin-banner llm-admin-banner-error" role="alert">
          {searchError}
        </p>
      ) : null}
      {searchMatch ? (
        <p className="llm-admin-hint" role="status">
          Matched: {searchMatch}
        </p>
      ) : null}
      <div
        ref={containerRef}
        className="llm-admin-map"
        role="region"
        aria-label="Venue location map picker"
      />
      {mapError ? (
        <p className="llm-admin-banner llm-admin-banner-error" role="alert">
          {mapError}
        </p>
      ) : null}
    </div>
  );
}
