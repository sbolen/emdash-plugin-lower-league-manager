import * as React from "react";
import { formatCoordinates, readVenueCoordinates } from "../lib/geo";
import type { VenueDocument } from "../storage/schema";
import { adminApi } from "./api";
import { VenueMapPicker } from "./VenueMapPicker";
import {
  AdminPageHeader,
  ErrorBanner,
  Field,
  FormActions,
  LoadingRow,
  SuccessBanner,
  useAdminResource,
} from "./ui";

interface VenueFormState {
  id: number | null;
  name: string;
  slug: string;
  address_line1: string;
  address_line2: string;
  city: string;
  region: string;
  postal_code: string;
  country: string;
  notes: string;
  latitude: string;
  longitude: string;
}

function emptyForm(): VenueFormState {
  return {
    id: null,
    name: "",
    slug: "",
    address_line1: "",
    address_line2: "",
    city: "",
    region: "",
    postal_code: "",
    country: "",
    notes: "",
    latitude: "",
    longitude: "",
  };
}

function formFromVenue(venue: VenueDocument): VenueFormState {
  return {
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    address_line1: venue.address_line1 ?? "",
    address_line2: venue.address_line2 ?? "",
    city: venue.city ?? "",
    region: venue.region ?? "",
    postal_code: venue.postal_code ?? "",
    country: venue.country ?? "",
    notes: venue.notes ?? "",
    latitude: venue.latitude == null ? "" : String(venue.latitude),
    longitude: venue.longitude == null ? "" : String(venue.longitude),
  };
}

export function VenuesPage() {
  const load = React.useCallback(() => adminApi.venues.list(), []);
  const { data, loading, error, reload, setError } = useAdminResource(load);
  const [form, setForm] = React.useState<VenueFormState>(emptyForm);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const venues = data?.venues ?? [];

  const update = <K extends keyof VenueFormState>(
    key: K,
    value: VenueFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = { ...form, id: form.id ?? undefined };
      if (form.id === null) {
        await adminApi.venues.create(payload);
        setNotice("Venue created.");
      } else {
        await adminApi.venues.update(payload);
        setNotice("Venue saved.");
      }
      setForm(emptyForm());
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (venue: VenueDocument) => {
    if (
      !window.confirm(
        `Delete ${venue.name}? Teams and fixtures using it will be cleared.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.venues.delete(venue.id);
      if (form.id === venue.id) {
        setForm(emptyForm());
      }
      setNotice("Venue deleted.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="llm-admin">
      <AdminPageHeader
        title="Venues"
        description="Grounds and locations used by teams and fixtures."
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />

      <section className="llm-admin-card" aria-labelledby="venue-form-heading">
        <h2 id="venue-form-heading">
          {form.id === null ? "Add venue" : "Edit venue"}
        </h2>
        <form className="llm-admin-form" onSubmit={handleSubmit}>
          <Field label="Name" htmlFor="venue-name">
            <input
              id="venue-name"
              type="text"
              value={form.name}
              maxLength={120}
              required
              onChange={(event) => update("name", event.target.value)}
            />
          </Field>
          <Field
            label="URL slug"
            htmlFor="venue-slug"
            hint="Leave blank to generate from the name."
          >
            <input
              id="venue-slug"
              type="text"
              value={form.slug}
              onChange={(event) => update("slug", event.target.value)}
            />
          </Field>
          <Field label="Address line 1" htmlFor="venue-address-1">
            <input
              id="venue-address-1"
              type="text"
              value={form.address_line1}
              maxLength={160}
              onChange={(event) => update("address_line1", event.target.value)}
            />
          </Field>
          <Field label="Address line 2" htmlFor="venue-address-2">
            <input
              id="venue-address-2"
              type="text"
              value={form.address_line2}
              maxLength={160}
              onChange={(event) => update("address_line2", event.target.value)}
            />
          </Field>
          <Field label="City" htmlFor="venue-city">
            <input
              id="venue-city"
              type="text"
              value={form.city}
              onChange={(event) => update("city", event.target.value)}
            />
          </Field>
          <Field label="Region / state" htmlFor="venue-region">
            <input
              id="venue-region"
              type="text"
              value={form.region}
              onChange={(event) => update("region", event.target.value)}
            />
          </Field>
          <Field label="Postal code" htmlFor="venue-postal">
            <input
              id="venue-postal"
              type="text"
              value={form.postal_code}
              onChange={(event) => update("postal_code", event.target.value)}
            />
          </Field>
          <Field label="Country" htmlFor="venue-country">
            <input
              id="venue-country"
              type="text"
              value={form.country}
              onChange={(event) => update("country", event.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor="venue-notes" wide>
            <textarea
              id="venue-notes"
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </Field>
          <VenueMapPicker
            key={form.id ?? "new"}
            latitude={form.latitude}
            longitude={form.longitude}
            onChange={(latitude, longitude) =>
              setForm((current) => ({ ...current, latitude, longitude }))
            }
          />
          <Field
            label="Latitude"
            htmlFor="venue-latitude"
            hint="Decimal degrees, -90 to 90."
          >
            <input
              id="venue-latitude"
              type="text"
              inputMode="decimal"
              value={form.latitude}
              placeholder="39.7817"
              onChange={(event) => update("latitude", event.target.value)}
            />
          </Field>
          <Field
            label="Longitude"
            htmlFor="venue-longitude"
            hint="Decimal degrees, -180 to 180."
          >
            <input
              id="venue-longitude"
              type="text"
              inputMode="decimal"
              value={form.longitude}
              placeholder="-89.6501"
              onChange={(event) => update("longitude", event.target.value)}
            />
          </Field>
          <FormActions
            busy={busy}
            editing={form.id !== null}
            onCancel={() => setForm(emptyForm())}
          />
        </form>
      </section>

      <section className="llm-admin-card" aria-labelledby="venues-list-heading">
        <h2 id="venues-list-heading">All venues</h2>
        <div className="llm-admin-table-wrap">
          <table className="llm-admin-table">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Slug</th>
                <th>Location</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingRow colSpan={4} />
              ) : venues.length === 0 ? (
                <tr>
                  <td colSpan={4} className="llm-admin-empty">
                    No venues yet.
                  </td>
                </tr>
              ) : (
                venues.map((venue) => (
                  <tr key={venue.id}>
                    <td>
                      <strong>{venue.name}</strong>
                    </td>
                    <td>{venue.slug}</td>
                    <td className="llm-admin-muted">
                      {[
                        venue.address_line1,
                        venue.city,
                        venue.region,
                        venue.country,
                      ]
                        .filter(Boolean)
                        .join(", ") || "—"}
                      {(() => {
                        const coordinates = readVenueCoordinates(
                          venue.latitude,
                          venue.longitude,
                        );
                        return coordinates ? (
                          <div className="llm-admin-hint">
                            {formatCoordinates(
                              coordinates.latitude,
                              coordinates.longitude,
                            )}
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td>
                      <div className="llm-admin-cell-actions">
                        <button
                          className="llm-admin-button llm-admin-button-small"
                          type="button"
                          onClick={() => {
                            setForm(formFromVenue(venue));
                            setNotice(null);
                            setError(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="llm-admin-button llm-admin-button-small llm-admin-button-danger"
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(venue)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
