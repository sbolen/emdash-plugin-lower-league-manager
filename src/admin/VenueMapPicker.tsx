import * as React from "react";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import {
  isValidLatitude,
  isValidLongitude,
  parseCoordinateInput,
  VENUE_MAP_DEFAULT_CENTER,
  VENUE_MAP_DEFAULT_ZOOM,
  VENUE_MAP_FOCUS_ZOOM,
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
  const [mapError, setMapError] = React.useState<string | null>(null);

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
            zoom: initial ? VENUE_MAP_FOCUS_ZOOM : VENUE_MAP_DEFAULT_ZOOM,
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

  return (
    <div className="llm-admin-field llm-admin-field-wide">
      <div className="llm-admin-map-header">
        <span className="llm-admin-field-label">Map location</span>
        <button
          className="llm-admin-button llm-admin-button-small"
          type="button"
          disabled={!parsed}
          onClick={() => onChange("", "")}
        >
          Clear location
        </button>
      </div>
      <p className="llm-admin-hint">
        Click the map to place the venue marker or drag it to adjust. You can
        also enter latitude and longitude manually below. Maps use OpenFreeMap
        and OpenStreetMap data.
      </p>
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
