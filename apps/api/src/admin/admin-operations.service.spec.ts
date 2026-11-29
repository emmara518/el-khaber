/**
 * Admin lifecycle tests (DB-free): rejected requests are terminal, cannot be
 * reassigned, and only a Super Admin audited reopen returns them to pending.
 * The reopen is deployment-authorized in the controller (`@AdminRoles`); this
 * spec covers the service rules and audit evidence.
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminOperationsService } from './admin-operations.service';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const REQUEST = '22222222-2222-4222-8222-222222222222';
const CUSTOMER = '33333333-3333-4333-8333-333333333333';
const PROFILE = '44444444-4444-4444-8444-444444444444';
const TECH_USER = '55555555-5555-4555-8555-555555555555';

interface Mocks {
  service: AdminOperationsService;
  status: { value: string };
  requestFindFirst: ReturnType<typeof vi.fn>;
  updateMany: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  historyCreate: ReturnType<typeof vi.fn>;
  auditCreate: ReturnType<typeof vi.fn>;
  profileFindFirst: ReturnType<typeof vi.fn>;
  notificationCreate: ReturnType<typeof vi.fn>;
  transaction: ReturnType<typeof vi.fn>;
}

function createService(initialStatus = 'rejected'): Mocks {
  const status = { value: initialStatus };
  const updateMany = vi.fn().mockResolvedValue({ count: 1 });
  const update = vi.fn(async () => ({ id: REQUEST, status: status.value, customerId: CUSTOMER }));
  const historyCreate = vi.fn().mockResolvedValue(undefined);
  const auditCreate = vi.fn().mockResolvedValue(undefined);
  const notificationCreate = vi.fn().mockResolvedValue(undefined);

  const requestFindFirst = vi.fn(async () => ({
    id: REQUEST,
    status: status.value,
    customerId: CUSTOMER,
    technicianId: PROFILE,
    acceptedAt: null,
    startedAt: null,
  }));

  const profileFindFirst = vi
    .fn()
    .mockResolvedValue({ id: PROFILE, userId: TECH_USER, verificationStatus: 'verified' });

  const prisma = {
    serviceRequest: {
      findFirst: requestFindFirst,
      updateMany,
      update,
    },
    technicianProfile: { findFirst: profileFindFirst },
    serviceRequestStatusHistory: { create: historyCreate },
    auditLog: { create: auditCreate },
    $executeRaw: vi.fn().mockResolvedValue(0),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  const notifications = { create: notificationCreate };
  return {
    service: new AdminOperationsService(prisma as never, notifications as never),
    status,
    requestFindFirst,
    updateMany,
    update,
    historyCreate,
    auditCreate,
    profileFindFirst,
    notificationCreate,
    transaction: prisma.$transaction,
  };
}

describe('Super Admin reopen', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService('rejected');
  });

  it('reopens rejected → pending on the SAME request/technician with audit + history', async () => {
    const result = await mocks.service.reopenServiceRequest(
      ADMIN,
      REQUEST,
      '  إعادة فتح بعد مراجعة  ',
    );

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: REQUEST, status: 'rejected' },
      data: { status: 'pending' },
    });
    expect(mocks.historyCreate).toHaveBeenCalledWith({
      data: {
        serviceRequestId: REQUEST,
        fromStatus: 'rejected',
        toStatus: 'pending',
        changedByUserId: null,
        note: 'إعادة فتح بعد مراجعة',
      },
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorAdminId: ADMIN,
        entityType: 'service_request',
        entityId: REQUEST,
        action: 'admin.service_request.reopen',
        beforeJson: { status: 'rejected', technicianId: PROFILE },
        afterJson: {
          status: 'pending',
          technicianId: PROFILE,
          reason: 'إعادة فتح بعد مراجعة',
        },
      }),
    });
    expect(mocks.notificationCreate).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ id: REQUEST, status: 'pending', technicianId: PROFILE });
  });

  it('keeps the technician assignment (no reassignment)', async () => {
    const result = await mocks.service.reopenServiceRequest(ADMIN, REQUEST, 'مراجعة الطلب');
    expect(result['technicianId']).toBe(PROFILE);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('requires a reason (minimum 4 characters)', async () => {
    for (const reason of ['   ', 'abc']) {
      await expect(
        mocks.service.reopenServiceRequest(ADMIN, REQUEST, reason),
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        status: 400,
      });
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('cannot reopen a cancelled request', async () => {
    mocks = createService('cancelled');
    await expect(
      mocks.service.reopenServiceRequest(ADMIN, REQUEST, 'إعادة فتح'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('cannot reopen a completed request', async () => {
    mocks = createService('completed');
    await expect(
      mocks.service.reopenServiceRequest(ADMIN, REQUEST, 'إعادة فتح'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown request', async () => {
    mocks.requestFindFirst.mockResolvedValue(null);
    await expect(
      mocks.service.reopenServiceRequest(ADMIN, REQUEST, 'إعادة فتح'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('surfaces a concurrent change as 409 without audit/notification', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      mocks.service.reopenServiceRequest(ADMIN, REQUEST, 'إعادة فتح'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.auditCreate).not.toHaveBeenCalled();
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });
});

describe('rejected requests cannot be reassigned', () => {
  it('rejects admin assignment when the request is rejected', async () => {
    const mocks = createService('rejected');
    await expect(mocks.service.assignServiceRequest(ADMIN, REQUEST, PROFILE)).rejects.toMatchObject(
      { code: 'CONFLICT', status: 409 },
    );
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});

describe('admin status override cannot bypass the lifecycle', () => {
  it('rejects pending as an override target', async () => {
    const mocks = createService('in_progress');
    await expect(
      mocks.service.setServiceRequestStatus(ADMIN, REQUEST, 'pending'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects rejected as an override target', async () => {
    const mocks = createService('in_progress');
    await expect(
      mocks.service.setServiceRequestStatus(ADMIN, REQUEST, 'rejected'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('cannot move a rejected request to any other status', async () => {
    const mocks = createService('rejected');
    await expect(
      mocks.service.setServiceRequestStatus(ADMIN, REQUEST, 'accepted'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('cannot move a cancelled/completed request back to an active status', async () => {
    for (const terminal of ['cancelled', 'completed'] as const) {
      const mocks = createService(terminal);
      await expect(
        mocks.service.setServiceRequestStatus(ADMIN, REQUEST, 'in_progress'),
      ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
      expect(mocks.update).not.toHaveBeenCalled();
    }
  });

  it('still allows an active-state operational correction (audited, atomic guard)', async () => {
    const mocks = createService('in_progress');

    const result = await mocks.service.setServiceRequestStatus(ADMIN, REQUEST, 'completed');

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: REQUEST, status: 'in_progress' },
      data: expect.objectContaining({ status: 'completed' }),
    });
    expect(mocks.historyCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: 'in_progress',
        toStatus: 'completed',
        changedByUserId: null,
      }),
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorAdminId: ADMIN,
        action: 'admin.service_request.override',
        beforeJson: { status: 'in_progress' },
        afterJson: { status: 'completed' },
      }),
    });
    expect(result).toMatchObject({ id: REQUEST, status: 'completed' });
  });

  it('surfaces a concurrent transition as 409 without writing (atomic guard)', async () => {
    const mocks = createService('in_progress');
    mocks.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      mocks.service.setServiceRequestStatus(ADMIN, REQUEST, 'completed'),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });
});
