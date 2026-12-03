/**
 * Favorites feature model (docs/07_API.md §13, docs/04_UI_UX.md §10).
 *
 * The customer saves favorite technicians/merchants for quick access.
 * The contract below mirrors the API `FavoriteSummaryDto` (one target
 * XOR the other) rendered as the established Arabic card model.
 */

export type FavoriteKind = 'technician' | 'merchant';

/** One favorites-list row, display-ready. */
export interface FavoriteItem {
  /** Favorite row id — the DELETE /favorites/:id target. */
  id: string;
  kind: FavoriteKind;
  /** Technician profile id (kind === 'technician'), else null. */
  technicianId: string | null;
  /** Merchant profile id (kind === 'merchant'), else null. */
  merchantId: string | null;
  /** Server-provided name; the fallback text is applied here. */
  titleAr: string;
  /** Technician specialties joined, or the merchant storefront line. */
  subtitleAr: string;
  /** Server-issued avatar/logo URL, or null for the initials fallback. */
  imageUrl: string | null;
  initialsAr: string;
  /** Technician rating; null for merchants (no rating contract yet). */
  rating: number | null;
  reviewCount: number | null;
  verified: boolean;
  savedLabelAr: string;
}

export interface FavoritesDataSource {
  /** The caller's favorites, newest first (server-paginated, bounded). */
  list(): Promise<ReadonlyArray<FavoriteItem>>;
  /**
   * The existing favorite for a target, or null. Bounded drain keeps
   * the lookup honest (up to the shared page cap) without inventing a
   * client-side filter over a partial window.
   */
  findFavoriteFor(input: { technicianId?: string; merchantId?: string }): Promise<FavoriteItem | null>;
  addTechnician(input: { technicianId: string }): Promise<FavoriteItem>;
  addMerchant(input: { merchantId: string }): Promise<FavoriteItem>;
  remove(input: { favoriteId: string }): Promise<void>;
}
