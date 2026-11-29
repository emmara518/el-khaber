/**
 * Service-request lifecycle service tests (DB-free).
 *
 * Prisma is fully mocked: the atomic `updateMany` guard, history write,
 * counterparty notification, and the rejected-terminal behavior are
 * verified without a database. The real migration/generated client remain
 * an explicit owner step (see the migration proposal).
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ServiceRequestsService } from './service-requests.service';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const PROFILE = '22222222-2222-4222-8222-222222222222';
const REQUEST = '33333333-3333-4333-8333-333333333333';
const CATEGORY = '44444444-4444-4444-8444-444444444444';

function detailRow(status: string): Record<string, unknown> {
  return {
    id: REQUEST,
    status,
    problemTitle: 'مشكلة',
    problemDescription: 'وصف المشكلة',
    applianceCategoryId: CATEGORY,
    serviceId: null,
    faultId: null,
    technicianId: PROFILE,
    scheduledAt: null,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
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

interface Mocks {
  service: ServiceRequestsService;
  state: { status: string };
  requestFindFirst: ReturnType<typeof vi.fn>;
  updateMany: ReturnType<typeof vi.fn>;
  historyCreate: ReturnType<typeof vi.fn>;
  historyFindMany: ReturnType<typeof vi.fn>;
  profileFindFirst: ReturnType<typeof vi.fn>;
  notificationCreate: ReturnType<typeof vi.fn>;
}

function createService(initialStatus = 'pending'): Mocks {
  const state = { status: initialStatus };
  const historyCreate = vi.fn().mockResolvedValue(undefined);
  const historyFindMany = vi.fn().mockResolvedValue([]);
  const profileFindFirst = vi
    .fn()
    .mockResolvedValue({ id: PROFILE, verificationStatus: 'verified' });
  const notificationCreate = vi.fn().mockResolvedValue(undefined);

  const requestFindFirst = vi.fn(async (args: { select?: Record<string, unknown> }) => {
    const select = args.select ?? {};
    // The counterparty lookup selects exactly customerId + technicianId.
    if (select['customerId'] === true && select['technicianId'] === true) {
      return { customerId: CUSTOMER, technicianId: PROFILE };
    }
    return detailRow(state.status);
  });

  const updateMany = vi.fn(
    async (args: { where: { status?: string }; data: { status?: string } }) => {
      if (args.where.status === state.status) {
        state.status = String(args.data.status);
        return { count: 1 };
      }
      return { count: 0 };
    },
  );

  const prisma = {
    serviceRequest: {
      findFirst: requestFindFirst,
      updateMany,
      findUnique: vi.fn().mockResolvedValue({ technicianId: PROFILE }),
    },
    serviceRequestStatusHistory: {
      create: historyCreate,
      findMany: historyFindMany,
    },
    technicianProfile: { findFirst: profileFindFirst },
    $executeRaw: vi.fn().mockResolvedValue(0),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };

  const notifications = { create: notificationCreate };
  const service = new ServiceRequestsService(prisma as never, notifications as never);

  return {
    service,
    state,
    requestFindFirst,
    updateMany,
    historyCreate,
    historyFindMany,
    profileFindFirst,
    notificationCreate,
  };
}

describe('technician rejection', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService('pending');
  });

  it('writes pending → rejected (never cancelled) with history + customer notification', async () => {
    const result = await mocks.service.reject({ id: CUSTOMER, role: 'technician' }, REQUEST);

    expect(mocks.updateMany).toHaveBeenCalledOnce();
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: REQUEST, technicianId: PROFILE, status: 'pending' },
        data: { status: 'rejected' },
      }),
    );
    expect(mocks.historyCreate).toHaveBeenCalledWith({
      data: {
        serviceRequestId: REQUEST,
        fromStatus: 'pending',
        toStatus: 'rejected',
        changedByUserId: CUSTOMER,
      },
    });
    expect(mocks.notificationCreate).toHaveBeenCalledWith(
      CUSTOMER,
      expect.objectContaining({
        titleAr: expect.stringContaining('رفض'),
        dataJson: { serviceRequestId: REQUEST, status: 'rejected' },
      }),
      expect.anything(),
    );
    expect(result.status).toBe('rejected');
  });

  it('accepts a rejection from accepted as a second guarded rule', async () => {
    mocks.state.status = 'accepted';

    const result = await mocks.service.reject({ id: CUSTOMER, role: 'technician' }, REQUEST);

    expect(mocks.updateMany).toHaveBeenCalledTimes(2);
    expect(mocks.updateMany.mock.calls[1]?.[0]).toMatchObject({
      where: { id: REQUEST, technicianId: PROFILE, status: 'accepted' },
      data: { status: 'rejected' },
    });
    expect(mocks.historyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ fromStatus: 'accepted', toStatus: 'rejected' }),
      }),
    );
    expect(result.status).toBe('rejected');
  });

  it('refuses to reject an already-rejected request (409, no side effects)', async () => {
    mocks.state.status = 'rejected';

    await expect(
      mocks.service.reject({ id: CUSTOMER, role: 'technician' }, REQUEST),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });

  it('refuses when the request was taken concurrently (409)', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      mocks.service.reject({ id: CUSTOMER, role: 'technician' }, REQUEST),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });
});

describe('rejected is terminal for users', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService('rejected');
  });

  it('technician cannot accept a rejected request', async () => {
    await expect(
      mocks.service.accept({ id: CUSTOMER, role: 'technician' }, REQUEST),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
  });

  it('technician cannot start a rejected request', async () => {
    await expect(
      mocks.service.start({ id: CUSTOMER, role: 'technician' }, REQUEST),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
  });

  it('technician cannot complete a rejected request', async () => {
    await expect(
      mocks.service.complete({ id: CUSTOMER, role: 'technician' }, REQUEST),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
  });

  it('customer cannot cancel a rejected request', async () => {
    await expect(
      mocks.service.cancel({ id: CUSTOMER, role: 'customer' }, REQUEST),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
  });
});
