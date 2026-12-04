/**
 * Technician/customer read scoping for the service-request list and detail
 * (DB-free).
 *
 * Latency chain (perf-remediation): the technician read paths used to
 * resolve `technician_profiles` by user_id BEFORE count/findMany/findFirst —
 * a sequential cross-region roundtrip per read. They now scope directly via
 * the relation filter `technician: { userId }` in the same query:
 *   - `technician_profiles.user_id` is UNIQUE, and
 *     `service_requests.technician_id` references it, so the relation filter
 *     matches exactly the rows the resolved profile id matched;
 *   - an account without a technician profile matches nothing — the same
 *     observable empty list / 404 as the previous early return.
 * This suite locks the scoping shape AND proves the read paths never touch
 * `technicianProfile` (the verification-checked mutation path still does).
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ServiceRequestsService } from './service-requests.service';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const TECH_USER = '22222222-2222-4222-8222-222222222222';
const REQUEST = '33333333-3333-4333-8333-333333333333';
const CATEGORY = '44444444-4444-4444-8444-444444444444';

function summaryRow(status: string): Record<string, unknown> {
  return {
    id: REQUEST,
    status,
    problemTitle: 'مشكلة',
    problemDescription: 'وصف المشكلة',
    applianceCategoryId: CATEGORY,
    serviceId: null,
    faultId: null,
    technicianId: '55555555-5555-4555-8555-555555555555',
    scheduledAt: null,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
    location: {
      label: 'المنزل',
      addressText: 'شارع',
      city: 'القاهرة',
    },
  };
}

function detailRow(status: string): Record<string, unknown> {
  return {
    ...summaryRow(status),
    acceptedAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    location: {
      label: 'المنزل',
      addressText: 'شارع',
      city: 'القاهرة',
      region: null,
      latitude: null,
      longitude: null,
    },
  };
}

interface ReadMocks {
  service: ServiceRequestsService;
  count: ReturnType<typeof vi.fn>;
  findMany: ReturnType<typeof vi.fn>;
  requestFindFirst: ReturnType<typeof vi.fn>;
  profileFindFirst: ReturnType<typeof vi.fn>;
}

function createService(): ReadMocks {
  const count = vi.fn().mockResolvedValue(1);
  const findMany = vi.fn().mockResolvedValue([summaryRow('pending')]);
  const requestFindFirst = vi.fn().mockResolvedValue(detailRow('pending'));
  const profileFindFirst = vi
    .fn()
    .mockResolvedValue({ id: '55555555-5555-4555-8555-555555555555' });

  const prisma = {
    serviceRequest: {
      count,
      findMany,
      findFirst: requestFindFirst,
    },
    serviceRequestStatusHistory: { findMany: vi.fn().mockResolvedValue([]) },
    technicianProfile: { findFirst: profileFindFirst },
  };

  const service = new ServiceRequestsService(prisma as never, { create: vi.fn() } as never);
  return { service, count, findMany, requestFindFirst, profileFindFirst };
}

describe('technician list scoping (single-roundtrip relation filter)', () => {
  let mocks: ReadMocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('scopes via technician.userId and never pre-loads the profile', async () => {
    const result = await mocks.service.list({ id: TECH_USER, role: 'technician' }, {
      page: 1,
      limit: 20,
    } as never);

    expect(mocks.profileFindFirst).not.toHaveBeenCalled();
    const where = (mocks.count.mock.calls[0]?.[0] as { where: Record<string, unknown> }).where;
    expect(where).toEqual({
      OR: [
        { status: 'pending', technician: { userId: TECH_USER } },
        { technician: { userId: TECH_USER }, status: { not: 'pending' } },
      ],
    });
    expect((mocks.findMany.mock.calls[0]?.[0] as { where: unknown }).where).toEqual(where);
    expect(result.meta.total).toBe(1);
    expect(result.items).toHaveLength(1);
  });

  it('applies the status filter to the same relation scope', async () => {
    await mocks.service.list(
      { id: TECH_USER, role: 'technician' },
      { page: 1, limit: 20, status: 'completed' } as never,
    );

    const where = (mocks.count.mock.calls[0]?.[0] as { where: Record<string, unknown> }).where;
    expect(where).toEqual({ status: 'completed', technician: { userId: TECH_USER } });
  });
});

describe('customer list scoping (unchanged shape)', () => {
  let mocks: ReadMocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('scopes by customerId and never touches technicianProfile', async () => {
    await mocks.service.list({ id: CUSTOMER, role: 'customer' }, { page: 2, limit: 20 } as never);

    expect(mocks.profileFindFirst).not.toHaveBeenCalled();
    expect(mocks.count.mock.calls[0]?.[0]).toMatchObject({ where: { customerId: CUSTOMER } });
  });
});

describe('technician detail scoping', () => {
  let mocks: ReadMocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('scopes via technician.userId in one query, without a profile pre-lookup', async () => {
    const dto = await mocks.service.detail({ id: TECH_USER, role: 'technician' }, REQUEST);

    expect(mocks.profileFindFirst).not.toHaveBeenCalled();
    expect(mocks.requestFindFirst.mock.calls[0]?.[0]).toMatchObject({
      where: { id: REQUEST, technician: { userId: TECH_USER } },
    });
    expect(dto.id).toBe(REQUEST);
  });

  it('returns 404 when no request is visible to this technician account', async () => {
    mocks.requestFindFirst.mockResolvedValue(null);

    await expect(
      mocks.service.detail({ id: TECH_USER, role: 'technician' }, REQUEST),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(mocks.profileFindFirst).not.toHaveBeenCalled();
  });
});

describe('customer detail scoping (unchanged shape)', () => {
  it('scopes by (id, customerId) and never touches technicianProfile', async () => {
    const mocks = createService();
    await mocks.service.detail({ id: CUSTOMER, role: 'customer' }, REQUEST);

    expect(mocks.profileFindFirst).not.toHaveBeenCalled();
    expect(mocks.requestFindFirst.mock.calls[0]?.[0]).toMatchObject({
      where: { id: REQUEST, customerId: CUSTOMER },
    });
  });
});
