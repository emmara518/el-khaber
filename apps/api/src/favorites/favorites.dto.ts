/**
 * Favorites contract (docs/07_API.md §13).
 *
 * A favorite targets exactly ONE provider — a technician profile OR a
 * merchant profile (technician XOR merchant, enforced by the DB CHECK
 * constraint on the `favorites` table). The server determines whether
 * the target is favoritable; the client only sends the target id.
 *
 * These DTO types live locally in the module: @khabir/shared-types is
 * generated from the ratified OpenAPI contract (ADR-0003) and favorites
 * are not part of it yet. Never hand-edit the generated package.
 */

/** Summary of the favorited technician (favorites list item payload). */
export interface FavoriteTechnicianTargetDto {
  /** TechnicianProfile id (canonical public technician id). */
  id: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Specialty service names (Arabic, active services only). */
  servicesAr: string[];
  ratingAverage: number | null;
  ratingCount: number;
}

/** Summary of the favorited merchant (favorites list item payload). */
export interface FavoriteMerchantTargetDto {
  /** MerchantProfile id. */
  id: string;
  businessName: string | null;
  logoUrl: string | null;
}

export type FavoriteKind = 'technician' | 'merchant';

/** One favorites-list row: the favorite id plus its resolved target. */
export interface FavoriteSummaryDto {
  id: string;
  kind: FavoriteKind;
  createdAt: string;
  /** Exactly one of the two is present (server-guaranteed XOR). */
  technician: FavoriteTechnicianTargetDto | null;
  merchant: FavoriteMerchantTargetDto | null;
}

/** POST /favorites body: `{ technician_id }` XOR `{ merchant_id }`. */
export interface CreateFavoriteInput {
  technician_id?: string;
  merchant_id?: string;
}
