/**
 * Favorites service (docs/07_API.md §13).
 *
 * The favorites feature is a CUSTOMER feature (docs/04_UI_UX.md §10):
 * the controller restricts the role; this service additionally treats
 * the caller as the only owner of their own favorites (owner-only read
 * and delete, IDOR-safe 404 for foreign rows).
 *
 * "Favoritable" is decided by the server, never the client:
 *   - technician: a real technician profile whose account is active and
 *     whose verification is `verified` — the same visibility the public
 *     discovery contract exposes (docs/06_DATABASE.md §10). A pending
 *     or suspended technician is not a favorite-able provider.
 *   - merchant: a real merchant profile whose account is active
 *     (merchant storefront content is browsable without a verification
 *     gate, matching the public store contract).
 *
 * Duplicate prevention follows the codebase's dominant create pattern
 * (reviews, technician services): explicit pre-check → 409, with the
 * DB unique constraint ([userId,technicianId] / [userId,merchantId])
 * as the race-safe backstop.
 */

import { buildPageMeta } from '@khabir/shared-types';
import { Injectable } from '@nestjs/common';

import {
  ConflictException,
  isUniqueConstraintError,
  NotFoundException,
} from '../common/errors';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../database/prisma.service';

import type {
  CreateFavoriteInput,
  FavoriteKind,
  FavoriteSummaryDto,
} from './favorites.dto';
import type { Prisma } from '@prisma/client';

const FAVORITE_SELECT = {
  id: true,
  createdAt: true,
  technician: {
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      ratingAverage: true,
      ratingCount: true,
      services: {
        where: { isActive: true },
        select: { service: { select: { nameAr: true } } },
      },
    },
  },
  merchant: {
    select: {
      id: true,
      businessName: true,
      logoUrl: true,
    },
  },
} satisfies Prisma.FavoriteSelect;

/**
 * Summary projections for the create path. They are byte-identical to the
 * corresponding branches of `FAVORITE_SELECT`, so a favorite created in
 * memory from the target lookup (`toSummaryDto`) yields the same DTO the
 * previous post-create `readSummary` roundtrip produced — without the
 * extra cross-region read.
 */
const SUMMARY_TECHNICIAN_SELECT = {
  id: true,
  displayName: true,
  avatarUrl: true,
  ratingAverage: true,
  ratingCount: true,
  services: {
    where: { isActive: true },
    select: { service: { select: { nameAr: true } } },
  },
} satisfies Prisma.TechnicianProfileSelect;

const SUMMARY_MERCHANT_SELECT = {
  id: true,
  businessName: true,
  logoUrl: true,
} satisfies Prisma.MerchantProfileSelect;

type FavoriteRow = Prisma.FavoriteGetPayload<{ select: typeof FAVORITE_SELECT }>;

function toSummaryDto(row: FavoriteRow): FavoriteSummaryDto {
  const kind: FavoriteKind = row.technician !== null ? 'technician' : 'merchant';
  return {
    id: row.id,
    kind,
    createdAt: row.createdAt.toISOString(),
    technician:
      row.technician === null
        ? null
        : {
            id: row.technician.id,
            displayName: row.technician.displayName,
            avatarUrl: row.technician.avatarUrl,
            servicesAr: row.technician.services.map((s) => s.service.nameAr),
            ratingAverage:
              row.technician.ratingAverage === null
                ? null
                : Number(row.technician.ratingAverage),
            ratingCount: row.technician.ratingCount,
          },
    merchant:
      row.merchant === null
        ? null
        : {
            id: row.merchant.id,
            businessName: row.merchant.businessName,
            logoUrl: row.merchant.logoUrl,
          },
  };
}

@Injectable()
export class FavoritesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The caller's favorites, newest first, paginated (docs/07 §19). */
  async list(
    userId: string,
    query: { page: number; limit: number },
  ): Promise<{ items: FavoriteSummaryDto[]; meta: ReturnType<typeof buildPageMeta> }> {
    const where: Prisma.FavoriteWhereInput = { userId };
    const [total, rows] = await Promise.all([
      this.prisma.favorite.count({ where }),
      this.prisma.favorite.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: FAVORITE_SELECT,
      }),
    ]);
    return { items: rows.map(toSummaryDto), meta: buildPageMeta(query.page, query.limit, total) };
  }

  /**
   * Favorite a technician XOR merchant. Idempotency boundary is honest:
   * the same target twice is a CONFLICT (the codebase's dominant
   * duplicate contract), not a silent re-create.
   */
  async create(userId: string, input: CreateFavoriteInput): Promise<FavoriteSummaryDto> {
    if (input.technician_id !== undefined) {
      return this.createForTechnician(userId, input.technician_id);
    }
    // The zod schema guarantees exactly one target kind.
    return this.createForMerchant(userId, input.merchant_id as string);
  }

  /** Owner-only delete; a foreign or unknown id is the same 404 (no leak). */
  async remove(userId: string, favoriteId: string): Promise<void> {
    const row = await this.prisma.favorite.findFirst({
      where: { id: favoriteId, userId },
      select: {
        id: true,
        technicianId: true,
        merchantId: true,
        createdAt: true,
      },
    });
    if (row === null) {
      throw new NotFoundException('Favorite not found');
    }
    await this.prisma.favorite.delete({ where: { id: row.id } });
    await this.audit.log({
      actorUserId: userId,
      entityType: 'favorite',
      entityId: row.id,
      action: 'favorites.remove',
      before: {
        technicianId: row.technicianId,
        merchantId: row.merchantId,
        createdAt: row.createdAt.toISOString(),
      },
    });
  }

  private async createForTechnician(
    userId: string,
    technicianId: string,
  ): Promise<FavoriteSummaryDto> {
    // Favoritable = a real, active, VERIFIED technician (public-visibility rule).
    // Latency chain (perf-remediation): the favoritability lookup and the
    // duplicate pre-check are independent reads — they run concurrently
    // (one cross-region roundtrip instead of two). The technician select
    // carries the summary fields (display name, avatar, rating, active
    // services), so the post-create summary read is replaced by in-memory
    // assembly — the response contract is byte-identical.
    const [technician, duplicate] = await Promise.all([
      this.prisma.technicianProfile.findFirst({
        where: { id: technicianId, verificationStatus: 'verified', user: { status: 'active' } },
        select: SUMMARY_TECHNICIAN_SELECT,
      }),
      this.prisma.favorite.findFirst({
        where: { userId, technicianId },
        select: { id: true },
      }),
    ]);
    if (technician === null) {
      throw new NotFoundException('Technician not found');
    }
    if (duplicate !== null) {
      throw new ConflictException('Already in favorites');
    }
    let favoriteId: string;
    let createdAt: Date;
    try {
      const created = await this.prisma.favorite.create({
        data: { userId, technicianId: technician.id },
        select: { id: true, createdAt: true },
      });
      favoriteId = created.id;
      createdAt = created.createdAt;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('Already in favorites');
      }
      throw error;
    }
    await this.audit.log({
      actorUserId: userId,
      entityType: 'favorite',
      entityId: favoriteId,
      action: 'favorites.add',
      after: { kind: 'technician', technicianId: technician.id },
    });
    return toSummaryDto({ id: favoriteId, createdAt, technician, merchant: null });
  }

  private async createForMerchant(
    userId: string,
    merchantId: string,
  ): Promise<FavoriteSummaryDto> {
    // Favoritable = a real merchant profile with an active account.
    // Same concurrent favoritability + duplicate reads and in-memory
    // summary assembly as the technician path.
    const [merchant, duplicate] = await Promise.all([
      this.prisma.merchantProfile.findFirst({
        where: { id: merchantId, user: { status: 'active' } },
        select: SUMMARY_MERCHANT_SELECT,
      }),
      this.prisma.favorite.findFirst({
        where: { userId, merchantId },
        select: { id: true },
      }),
    ]);
    if (merchant === null) {
      throw new NotFoundException('Merchant not found');
    }
    if (duplicate !== null) {
      throw new ConflictException('Already in favorites');
    }
    let favoriteId: string;
    let createdAt: Date;
    try {
      const created = await this.prisma.favorite.create({
        data: { userId, merchantId: merchant.id },
        select: { id: true, createdAt: true },
      });
      favoriteId = created.id;
      createdAt = created.createdAt;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('Already in favorites');
      }
      throw error;
    }
    await this.audit.log({
      actorUserId: userId,
      entityType: 'favorite',
      entityId: favoriteId,
      action: 'favorites.add',
      after: { kind: 'merchant', merchantId: merchant.id },
    });
    return toSummaryDto({ id: favoriteId, createdAt, technician: null, merchant });
  }
}
