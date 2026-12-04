/**
 * Favorites API contract types (docs/07_API.md §13) — local mirror of the
 * backend `FavoriteSummaryDto` the favorites module serves. One target
 * XOR the other is server-guaranteed.
 */

export interface FavoriteTechnicianTargetDto {
  id: string;
  displayName: string | null;
  avatarUrl: string | null;
  servicesAr: string[];
  ratingAverage: number | null;
  ratingCount: number;
}

export interface FavoriteMerchantTargetDto {
  id: string;
  businessName: string | null;
  logoUrl: string | null;
}

export type FavoriteKind = 'technician' | 'merchant';

export interface FavoriteSummaryDto {
  id: string;
  kind: FavoriteKind;
  createdAt: string;
  technician: FavoriteTechnicianTargetDto | null;
  merchant: FavoriteMerchantTargetDto | null;
}
