/**
 * Unit tests for the Favorites service (docs/07_API.md §13).
 *
 * Prisma + Audit are fully mocked (no database, no network): favoritable
 * validation, duplicate handling, ownership on delete, and audit events
 * are verified against a stubbed client.
 *
 * Latency chain (perf-remediation): the create path resolves the target
 * summary from the SAME favoritability lookup (concurrent with the
 * duplicate pre-check) and assembles the DTO in memory after the create —
 * the specs below assert that contract (no post-create re-read) plus the
 * unchanged 404/409/audit behavior.
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConflictException, NotFoundException } from '../common/errors';
import { FavoritesService } from './favorites.service';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const OTHER_CUSTOMER = '22222222-2222-4222-8222-222222222222';
const TECHNICIAN = '33333333-3333-4333-8333-333333333333';
const MERCHANT = '44444444-4444-4444-8444-444444444444';
const FAVORITE = '55555555-5555-4555-8555-555555555555';

interface Mocks {
  service: FavoritesService;
  favorite: {
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    findFirstOrThrow: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  technicianProfile: { findFirst: ReturnType<typeof vi.fn> };
  merchantProfile: { findFirst: ReturnType<typeof vi.fn> };
  auditLog: ReturnType<typeof vi.fn>;
}

function createService(): Mocks {
  const favorite = {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    findFirstOrThrow: vi.fn(),
    delete: vi.fn(),
  };
  const technicianProfile = { findFirst: vi.fn() };
  const merchantProfile = { findFirst: vi.fn() };
  const prisma: Record<string, unknown> = {
    favorite,
    technicianProfile,
    merchantProfile,
  };
  const auditLog = vi.fn().mockResolvedValue(undefined);
  const audit = { log: auditLog };
  const service = new FavoritesService(prisma as never, audit as never);
  return { service, favorite, technicianProfile, merchantProfile, auditLog };
}

/** A favorite row as Prisma would return it with FAVORITE_SELECT. */
function technicianRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: FAVORITE,
    createdAt: new Date('2026-11-30T10:00:00.000Z'),
    technician: {
      id: TECHNICIAN,
      displayName: 'فني معتمد',
      avatarUrl: 'https://cdn.example.com/a.png',
      ratingAverage: 4.5,
      ratingCount: 12,
      services: [{ service: { nameAr: 'صيانة غسالات' } }],
    },
    merchant: null,
    ...overrides,
  };
}

/** The technician SUMMARY projection the favoritability lookup returns. */
function technicianSummaryRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: TECHNICIAN,
    displayName: 'فني معتمد',
    avatarUrl: 'https://cdn.example.com/a.png',
    ratingAverage: 4.5,
    ratingCount: 12,
    services: [{ service: { nameAr: 'صيانة غسالات' } }],
    ...overrides,
  };
}

const CREATED_AT = new Date('2026-12-01T08:30:00.000Z');

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('FavoritesService.create — technician targets', () => {
  it('creates a technician favorite and audits favorites.add', async () => {
    const m = createService();
    m.technicianProfile.findFirst.mockResolvedValueOnce(technicianSummaryRow());
    m.favorite.findFirst.mockResolvedValueOnce(null); // no duplicate
    m.favorite.create.mockResolvedValueOnce({ id: FAVORITE, createdAt: CREATED_AT });

    const summary = await m.service.create(CUSTOMER, { technician_id: TECHNICIAN });

    expect(summary.id).toBe(FAVORITE);
    expect(summary.kind).toBe('technician');
    expect(summary.createdAt).toBe(CREATED_AT.toISOString());
    expect(summary.technician?.displayName).toBe('فني معتمد');
    expect(summary.technician?.servicesAr).toEqual(['صيانة غسالات']);
    expect(summary.technician?.ratingAverage).toBe(4.5);
    expect(summary.merchant).toBeNull();
    expect(m.favorite.create).toHaveBeenCalledWith({
      data: { userId: CUSTOMER, technicianId: TECHNICIAN },
      select: { id: true, createdAt: true },
    });
    expect(m.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: CUSTOMER,
        entityType: 'favorite',
        entityId: FAVORITE,
        action: 'favorites.add',
        after: { kind: 'technician', technicianId: TECHNICIAN },
      }),
    );
  });

  it('resolves the target and duplicate check concurrently, without a post-create re-read', async () => {
    const m = createService();
    m.technicianProfile.findFirst.mockResolvedValueOnce(technicianSummaryRow());
    m.favorite.findFirst.mockResolvedValueOnce(null);
    m.favorite.create.mockResolvedValueOnce({ id: FAVORITE, createdAt: CREATED_AT });

    await m.service.create(CUSTOMER, { technician_id: TECHNICIAN });

    // One favoritability read + one duplicate read (the concurrent pair),
    // one create — and NO summary re-read after the create.
    expect(m.technicianProfile.findFirst).toHaveBeenCalledTimes(1);
    expect(m.favorite.findFirst).toHaveBeenCalledTimes(1);
    expect(m.favorite.create).toHaveBeenCalledTimes(1);
    expect(m.favorite.findFirstOrThrow).not.toHaveBeenCalled();
  });

  it('rejects a duplicate with 409 (pre-check), without creating or auditing', async () => {
    const m = createService();
    m.technicianProfile.findFirst.mockResolvedValueOnce(technicianSummaryRow());
    m.favorite.findFirst.mockResolvedValueOnce({ id: FAVORITE }); // already favorited

    await expect(
      m.service.create(CUSTOMER, { technician_id: TECHNICIAN }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(m.favorite.create).not.toHaveBeenCalled();
    expect(m.auditLog).not.toHaveBeenCalled();
  });

  it('maps the DB unique-constraint race to 409 as well', async () => {
    const m = createService();
    m.technicianProfile.findFirst.mockResolvedValueOnce(technicianSummaryRow());
    m.favorite.findFirst.mockResolvedValueOnce(null); // race: duplicate created concurrently
    m.favorite.create.mockRejectedValueOnce({ code: 'P2002' });

    await expect(
      m.service.create(CUSTOMER, { technician_id: TECHNICIAN }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(m.auditLog).not.toHaveBeenCalled();
  });

  it('refuses an unknown technician with 404', async () => {
    const m = createService();
    m.technicianProfile.findFirst.mockResolvedValueOnce(null);

    await expect(
      m.service.create(CUSTOMER, { technician_id: TECHNICIAN }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(m.favorite.create).not.toHaveBeenCalled();
  });

  it('applies the favoritable rule to the DB query (verified + active account)', async () => {
    // Favoritable is server-decided: the where clause must carry the same
    // public-visibility rule discovery uses (verified technician, active user).
    const m = createService();
    m.technicianProfile.findFirst.mockResolvedValueOnce(null); // DB filters unverified/suspended out

    await expect(
      m.service.create(CUSTOMER, { technician_id: TECHNICIAN }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const args = m.technicianProfile.findFirst.mock.calls[0]?.[0] as {
      where: { verificationStatus: string; user: { status: string } };
    };
    expect(args.where.verificationStatus).toBe('verified');
    expect(args.where.user.status).toBe('active');
  });
});

describe('FavoritesService.create — merchant targets', () => {
  it('creates a merchant favorite and audits favorites.add', async () => {
    const m = createService();
    m.merchantProfile.findFirst.mockResolvedValueOnce({
      id: MERCHANT,
      businessName: 'متجر الخبير',
      logoUrl: null,
    });
    m.favorite.findFirst.mockResolvedValueOnce(null);
    m.favorite.create.mockResolvedValueOnce({ id: FAVORITE, createdAt: CREATED_AT });

    const summary = await m.service.create(CUSTOMER, { merchant_id: MERCHANT });

    expect(summary.kind).toBe('merchant');
    expect(summary.merchant?.businessName).toBe('متجر الخبير');
    expect(summary.technician).toBeNull();
    expect(m.favorite.findFirstOrThrow).not.toHaveBeenCalled();
    expect(m.favorite.create).toHaveBeenCalledWith({
      data: { userId: CUSTOMER, merchantId: MERCHANT },
      select: { id: true, createdAt: true },
    });
    expect(m.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'favorites.add',
        after: { kind: 'merchant', merchantId: MERCHANT },
      }),
    );
  });

  it('refuses an unknown merchant with 404', async () => {
    const m = createService();
    m.merchantProfile.findFirst.mockResolvedValueOnce(null);

    await expect(
      m.service.create(CUSTOMER, { merchant_id: MERCHANT }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects a duplicate merchant favorite with 409', async () => {
    const m = createService();
    m.merchantProfile.findFirst.mockResolvedValueOnce({
      id: MERCHANT,
      businessName: 'متجر الخبير',
      logoUrl: null,
    });
    m.favorite.findFirst.mockResolvedValueOnce({ id: FAVORITE });

    await expect(
      m.service.create(CUSTOMER, { merchant_id: MERCHANT }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('FavoritesService.list', () => {
  it('lists only the caller favorites with server page meta', async () => {
    const m = createService();
    m.favorite.count.mockResolvedValueOnce(1);
    m.favorite.findMany.mockResolvedValueOnce([technicianRow()]);

    const { items, meta } = await m.service.list(CUSTOMER, { page: 1, limit: 20 });

    expect(items).toHaveLength(1);
    expect(items[0]?.technician?.ratingAverage).toBe(4.5);
    expect(meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false });
    const args = m.favorite.findMany.mock.calls[0]?.[0] as { where: { userId: string } };
    expect(args.where.userId).toBe(CUSTOMER);
  });
});

describe('FavoritesService.remove', () => {
  it('deletes an owned favorite and audits favorites.remove', async () => {
    const m = createService();
    m.favorite.findFirst.mockResolvedValueOnce({
      id: FAVORITE,
      technicianId: TECHNICIAN,
      merchantId: null,
      createdAt: new Date('2026-11-30T10:00:00.000Z'),
    });
    m.favorite.delete.mockResolvedValueOnce({ id: FAVORITE });

    await m.service.remove(CUSTOMER, FAVORITE);

    expect(m.favorite.delete).toHaveBeenCalledWith({ where: { id: FAVORITE } });
    expect(m.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: CUSTOMER,
        entityType: 'favorite',
        entityId: FAVORITE,
        action: 'favorites.remove',
        before: expect.objectContaining({ technicianId: TECHNICIAN }),
      }),
    );
  });

  it('answers 404 for a favorite owned by another user (no existence leak)', async () => {
    const m = createService();
    // The ownership filter finds nothing — the same 404 as a missing row.
    m.favorite.findFirst.mockResolvedValue(null);

    await expect(m.service.remove(CUSTOMER, FAVORITE)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(m.service.remove(OTHER_CUSTOMER, FAVORITE)).rejects.toMatchObject({
      status: 404,
    });
    expect(m.favorite.delete).not.toHaveBeenCalled();
  });
});
