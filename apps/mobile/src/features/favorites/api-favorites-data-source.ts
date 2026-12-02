/**
 * Real API `FavoritesDataSource` (docs/07_API.md §13) — customer favorites.
 *
 * Endpoints (customer role only):
 * - GET /favorites — paginated rows with the resolved target summary,
 *   drained with the shared bounded-walk helper so counters and the
 *   favorite-state lookup never silently drop later pages,
 * - POST /favorites — `{ technician_id }` XOR `{ merchant_id }`
 *   (the server decides whether the target is favoritable),
 * - DELETE /favorites/:id — owner-only; unknown/foreign ids are 404.
 *
 * The server is the source of truth: rows render as returned, and a
 * duplicate add surfaces the honest CONFLICT error to the caller.
 */

import { getApi } from '../../lib/api-client';
import { formatArDate } from '../../lib/api-format';
import { drainPages } from '../../lib/api-query';
import { initialsOf } from '../../lib/request-labels';

import type {
  FavoriteItem,
  FavoritesDataSource,
} from './favorites-types';
import type { FavoriteSummaryDto } from './favorites.dto';

export type { FavoriteSummaryDto } from './favorites.dto';

function targetName(summary: FavoriteSummaryDto): string {
  if (summary.kind === 'technician') {
    return summary.technician?.displayName ?? 'فني معتمد';
  }
  return summary.merchant?.businessName ?? 'متجر';
}

function subtitleFor(summary: FavoriteSummaryDto): string {
  if (summary.kind === 'technician') {
    return summary.technician?.servicesAr.join(' · ') ?? '';
  }
  return 'متجر قطع وخدمات';
}

/** FavoriteSummaryDto → the display-ready FavoriteItem card model. */
export function mapFavoriteItem(summary: FavoriteSummaryDto): FavoriteItem {
  const name = targetName(summary);
  const isTechnician = summary.kind === 'technician';
  return {
    id: summary.id,
    kind: summary.kind,
    technicianId: isTechnician ? (summary.technician?.id ?? null) : null,
    merchantId: isTechnician ? null : (summary.merchant?.id ?? null),
    titleAr: name,
    subtitleAr: subtitleFor(summary),
    imageUrl: isTechnician
      ? (summary.technician?.avatarUrl ?? null)
      : (summary.merchant?.logoUrl ?? null),
    initialsAr: initialsOf(name),
    rating: isTechnician ? (summary.technician?.ratingAverage ?? null) : null,
    reviewCount: isTechnician ? (summary.technician?.ratingCount ?? null) : null,
    // The list only exposes verified technicians (server rule) — honest
    // rendering of what the API returns.
    verified: isTechnician,
    savedLabelAr: formatArDate(summary.createdAt),
  };
}

export class ApiFavoritesDataSource implements FavoritesDataSource {
  async list(): Promise<ReadonlyArray<FavoriteItem>> {
    const rows = await drainPages<FavoriteSummaryDto>((page, limit) =>
      getApi()
        .request<FavoriteSummaryDto[]>('GET', `/favorites?page=${page}&limit=${limit}`)
        .then((res) => ({ items: res.data, meta: res.meta })),
    );
    return rows.map(mapFavoriteItem);
  }

  async findFavoriteFor(input: {
    technicianId?: string;
    merchantId?: string;
  }): Promise<FavoriteItem | null> {
    const rows = await this.list();
    const match = rows.find(
      (row) =>
        (input.technicianId !== undefined && row.technicianId === input.technicianId) ||
        (input.merchantId !== undefined && row.merchantId === input.merchantId),
    );
    return match ?? null;
  }

  async addTechnician(input: { technicianId: string }): Promise<FavoriteItem> {
    const res = await getApi().request<FavoriteSummaryDto>('POST', '/favorites', {
      technician_id: input.technicianId,
    });
    return mapFavoriteItem(res.data);
  }

  async addMerchant(input: { merchantId: string }): Promise<FavoriteItem> {
    const res = await getApi().request<FavoriteSummaryDto>('POST', '/favorites', {
      merchant_id: input.merchantId,
    });
    return mapFavoriteItem(res.data);
  }

  async remove(input: { favoriteId: string }): Promise<void> {
    await getApi().request<void>(
      'DELETE',
      `/favorites/${encodeURIComponent(input.favoriteId)}`,
    );
  }
}
