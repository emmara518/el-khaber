/**
 * Customer locations (Profile > Locations).
 *
 * A location is a label plus optional address parts. Coordinates are NOT
 * part of this flow: the approved product direction is label/address-only
 * locations, and the backend treats latitude/longitude as optional.
 *
 * The preferred location is a customer-profile preference, separate from
 * the location record itself (GET/PATCH /customer/profile).
 */

export interface CustomerLocation {
  readonly id: string;
  readonly label: string;
  readonly addressText: string | null;
  readonly city: string | null;
  readonly region: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Editable payload. Empty strings intentionally clear optional fields on PATCH. */
export interface LocationInput {
  readonly label: string;
  readonly addressText?: string;
  readonly city?: string;
  readonly region?: string;
}

export interface LocationsSnapshot {
  readonly locations: ReadonlyArray<CustomerLocation>;
  readonly preferredLocationId: string | null;
}

export interface LocationsDataSource {
  /** GET /locations?page=1&limit=100 (server excludes archived records). */
  listLocations(): Promise<ReadonlyArray<CustomerLocation>>;
  /** GET /customer/profile -> preferredLocationId (null when unset). */
  getPreferredLocationId(): Promise<string | null>;
  /** POST /locations (label required; address parts optional). */
  createLocation(input: LocationInput): Promise<CustomerLocation>;
  /** PATCH /locations/:id (owner only). */
  updateLocation(id: string, input: LocationInput): Promise<CustomerLocation>;
  /** DELETE /locations/:id (backend soft-deletes). */
  deleteLocation(id: string): Promise<void>;
  /** PATCH /customer/profile { preferred_location_id } — null clears it. */
  setPreferredLocationId(id: string | null): Promise<string | null>;
}
