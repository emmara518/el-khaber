/**
 * ADMIN verification + catalog + service-request operations
 * (Task 10K). Sources: docs/09_ADMIN.md §6/§10/§11, docs/07 §18.
 *
 * Verification is a state machine (pending/verified/rejected/suspended),
 * Admin-only, audited — never arbitrated by a user role or hidden in a
 * client. Reviews moderation: admin list + deletion per policy (audited).
 * Service-request operation: admin detail + status override (audited).
 */

import { buildPageMeta } from '@khabir/shared-types';
import { Injectable, NotFoundException } from '@nestjs/common';

import { ConflictException, ValidationException } from '../common/errors';
import { PrismaService } from '../database/prisma.service';
import {
  requestAssignedNotification,
  requestReopenedNotification,
  requestStatusNotification,
  verificationNotification,
} from '../notifications/notification-events';
import { NotificationsService } from '../notifications/notifications.service';
import {
  canReopen,
  isAdminOverrideAllowed,
  type LifecycleStatus,
} from '../service-requests/request-state';

import type { Prisma } from '@prisma/client';

// Verification state machine (docs/09_ADMIN.md §6).
type VerificationState = 'pending' | 'verified' | 'rejected' | 'suspended';

/**
 * Status-override TARGETS. `pending` and `rejected` are deliberately absent:
 * pending is the initial state only (reopen has its own Super Admin flow) and
 * rejection is a technician decision, never an administrative status change.
 * Terminal SOURCE states are additionally guarded in the service.
 */
const REQUEST_OVERWRITABLE: ReadonlySet<string> = new Set([
  'accepted',
  'on_the_way',
  'in_progress',
  'completed',
  'cancelled',
]);

/**
 * Single-roundtrip metrics statement (same pattern as /ready). The ten
 * dashboard counts used to run as ten parallel Prisma counts — ten pool
 * connections per /admin/metrics call against a cross-region database.
 * Composed as scalar subqueries they still run server-side together
 * (same freshness, no caching) while collapsing the cost to one
 * roundtrip and one connection. Values are cast ::int so the raw row
 * carries plain numbers, matching the previous count() results.
 */
const METRICS_SQL = `
  SELECT
    (SELECT count(*)::int FROM "users")                                        AS "usersCount",
    (SELECT count(*)::int FROM "technician_profiles")                          AS "techniciansCount",
    (SELECT count(*)::int FROM "merchant_profiles")                            AS "merchantsCount",
    (SELECT count(*)::int FROM "service_requests" WHERE "status" = 'pending')  AS "pendingServiceRequests",
    (SELECT count(*)::int FROM "service_requests"
       WHERE "status" IN ('accepted', 'on_the_way', 'in_progress'))            AS "activeServiceRequests",
    (SELECT count(*)::int FROM "service_requests" WHERE "status" = 'completed')  AS "completedServiceRequests",
    (SELECT count(*)::int FROM "service_requests" WHERE "status" = 'cancelled')  AS "cancelledServiceRequests",
    (SELECT count(*)::int FROM "subscriptions" WHERE "status" = 'active')      AS "activeSubscriptions",
    (SELECT count(*)::int FROM "technician_profiles"
       WHERE "verification_status" = 'verified')                               AS "verifiedTechnicians",
    (SELECT count(*)::int FROM "merchant_profiles"
       WHERE "verification_status" = 'verified')                               AS "verifiedMerchants"
`;

/** Shape of the single merged metrics row. */
interface MetricsRow {
  usersCount: number;
  techniciansCount: number;
  merchantsCount: number;
  pendingServiceRequests: number;
  activeServiceRequests: number;
  completedServiceRequests: number;
  cancelledServiceRequests: number;
  activeSubscriptions: number;
  verifiedTechnicians: number;
  verifiedMerchants: number;
}

@Injectable()
export class AdminOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- Verification state machine (docs/09 §6) ------------------------------

  async listTechnicians(query: {
    page: number;
    limit: number;
    q?: string;
    verificationStatus?: string;
  }): Promise<{ items: Array<Record<string, unknown>>; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit } = query;
    const where: Prisma.TechnicianProfileWhereInput = {
      ...(query.verificationStatus !== undefined
        ? { verificationStatus: query.verificationStatus as never }
        : {}),
      ...(query.q !== undefined
        ? {
            OR: [
              { displayName: { contains: query.q, mode: 'insensitive' as const } },
              {
                user: {
                  OR: [
                    { email: { contains: query.q, mode: 'insensitive' as const } },
                    { phone: { contains: query.q } },
                  ],
                },
              },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.technicianProfile.count({ where }),
      this.prisma.technicianProfile.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          displayName: true,
          verificationStatus: true,
          experienceYears: true,
          completedServicesCount: true,
          ratingAverage: true,
          ratingCount: true,
          availabilityStatus: true,
          user: { select: { id: true, email: true, phone: true, status: true, createdAt: true } },
        },
      }),
    ]);
    return { items: rows, meta: buildPageMeta(page, limit, total) };
  }

  /**
   * Verification decision (docs/09 §6, WP-Admin-02). A review reason is
   * REQUIRED for rejected/suspended (400 otherwise); it is stored in
   * the audit trail and notified to the affected user. No document
   * store exists for technicians/merchants — the reviewable record is
   * the profile itself (fields, services, ratings, areas).
   */
  async setVerification(
    adminId: string,
    kind: 'technician' | 'merchant',
    profileId: string,
    status: VerificationState,
    reason?: string,
  ): Promise<Record<string, unknown>> {
    const trimmedReason = reason?.trim() ?? '';
    if ((status === 'rejected' || status === 'suspended') && trimmedReason.length === 0) {
      throw new ValidationException('A review reason is required to reject or suspend', {
        reason: 'Provide the review reason',
      });
    }
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      if (kind === 'technician') {
        const before = await tx.technicianProfile.findFirst({
          where: { id: profileId },
          select: { id: true, verificationStatus: true, userId: true },
        });
        if (before === null) {
          return 'not-found' as const;
        }
        if (before.verificationStatus === status) {
          return 'unchanged' as const;
        }
        const row = await tx.technicianProfile.update({
          where: { id: profileId },
          data: { verificationStatus: status },
          select: { id: true, verificationStatus: true, userId: true },
        });
        await tx.auditLog.create({
          data: {
            actorAdminId: adminId,
            entityType: 'technician_verification',
            entityId: profileId,
            action: `admin.verification.${status}`,
            beforeJson: { verificationStatus: before.verificationStatus } as never,
            afterJson: {
              verificationStatus: status,
              userId: row.userId,
              ...(trimmedReason.length > 0 ? { reason: trimmedReason } : {}),
            } as never,
          },
        });
        // Business event → persisted notification, same transaction (WP-2B):
        // the affected technician is notified of the decision; `pending`
        // never notifies and a rolled-back decision leaves no phantom row.
        // WP-Notifications: navigation payload carries ids only (no PII).
        if (status !== 'pending') {
          await this.notifications.create(
            row.userId,
            {
              ...verificationNotification(status, trimmedReason),
              dataJson: { profileId, kind: 'technician', status },
            },
            tx,
          );
        }
        return {
          id: row.id,
          verificationStatus: row.verificationStatus,
          userId: row.userId,
          at: now,
        } as const;
      }
      const before = await tx.merchantProfile.findFirst({
        where: { id: profileId },
        select: { id: true, verificationStatus: true, userId: true },
      });
      if (before === null) {
        return 'not-found' as const;
      }
      if (before.verificationStatus === status) {
        return 'unchanged' as const;
      }
      const row = await tx.merchantProfile.update({
        where: { id: profileId },
        data: { verificationStatus: status },
        select: { id: true, verificationStatus: true, userId: true },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: adminId,
          entityType: 'merchant_verification',
          entityId: profileId,
          action: `admin.verification.${status}`,
          beforeJson: { verificationStatus: before.verificationStatus } as never,
          afterJson: {
            verificationStatus: status,
            userId: row.userId,
            ...(trimmedReason.length > 0 ? { reason: trimmedReason } : {}),
          } as never,
        },
      });
      // Business event → persisted notification, same transaction (WP-2B).
      // WP-Notifications: navigation payload carries ids only (no PII).
      if (status !== 'pending') {
        await this.notifications.create(
          row.userId,
          {
            ...verificationNotification(status, trimmedReason),
            dataJson: { profileId, kind: 'merchant', status },
          },
          tx,
        );
      }
      return {
        id: row.id,
        verificationStatus: row.verificationStatus,
        userId: row.userId,
        at: now,
      } as const;
    });
    if (result === 'not-found') {
      throw new NotFoundException(
        `${kind === 'technician' ? 'Technician' : 'Merchant'} profile not found`,
      );
    }
    if (result === 'unchanged') {
      throw new ConflictException('Verification state already set');
    }
    return result;
  }

  async listMerchants(query: {
    page: number;
    limit: number;
    q?: string;
    verificationStatus?: string;
  }): Promise<{ items: Array<Record<string, unknown>>; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit } = query;
    const where: Prisma.MerchantProfileWhereInput = {
      ...(query.verificationStatus !== undefined
        ? { verificationStatus: query.verificationStatus as never }
        : {}),
      ...(query.q !== undefined
        ? {
            OR: [
              { businessName: { contains: query.q, mode: 'insensitive' as const } },
              { contactPhone: { contains: query.q } },
              { user: { email: { contains: query.q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.merchantProfile.count({ where }),
      this.prisma.merchantProfile.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          businessName: true,
          contactPhone: true,
          verificationStatus: true,
          user: { select: { id: true, email: true, status: true, createdAt: true } },
        },
      }),
    ]);
    return { items: rows, meta: buildPageMeta(page, limit, total) };
  }

  // --- Service-request operations ------------------------------------------

  async listServiceRequests(query: {
    page: number;
    limit: number;
    status?: string;
  }): Promise<{ items: Array<Record<string, unknown>>; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit } = query;
    const where: Prisma.ServiceRequestWhereInput =
      query.status !== undefined ? { status: query.status as never } : {};
    const [total, rows] = await Promise.all([
      this.prisma.serviceRequest.count({ where }),
      this.prisma.serviceRequest.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          status: true,
          problemTitle: true,
          problemDescription: true,
          scheduledAt: true,
          createdAt: true,
          customer: { select: { id: true, email: true } },
          technician: { select: { id: true, displayName: true } },
        },
      }),
    ]);
    return { items: rows, meta: buildPageMeta(page, limit, total) };
  }

  async setServiceRequestStatus(
    adminId: string,
    id: string,
    status: string,
  ): Promise<Record<string, unknown>> {
    if (!REQUEST_OVERWRITABLE.has(status)) {
      throw new ConflictException('Unsupported status');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const before = await tx.serviceRequest.findFirst({
        where: { id },
        select: {
          id: true,
          status: true,
          customerId: true,
          technicianId: true,
          acceptedAt: true,
          startedAt: true,
        },
      });
      if (before === null) {
        return 'not-found' as const;
      }
      if (before.status === status) {
        return 'unchanged' as const;
      }
      // Terminal requests (rejected/cancelled/completed) are final here.
      // Reopening is the dedicated, audited Super Admin flow; `pending` and
      // `rejected` are never override targets.
      if (!isAdminOverrideAllowed(before.status as LifecycleStatus, status as LifecycleStatus)) {
        return 'forbidden' as const;
      }
      const now = new Date();
      // Atomic guard on the observed source status: a concurrent technician
      // rejection/cancellation/completion wins instead of being overwritten.
      const updated = await tx.serviceRequest.updateMany({
        where: { id, status: before.status as never },
        data: {
          status: status as never,
          ...(['accepted', 'on_the_way', 'in_progress', 'completed'].includes(status)
            ? { acceptedAt: before.acceptedAt ?? now }
            : {}),
          ...(['on_the_way', 'in_progress', 'completed'].includes(status)
            ? { startedAt: before.startedAt ?? now }
            : {}),
          ...(status === 'cancelled' ? { cancelledAt: now } : {}),
          ...(status === 'completed' ? { completedAt: now } : {}),
        },
      });
      if (updated.count === 0) {
        return 'stale' as const;
      }
      if (before.technicianId !== null && before.status !== status) {
        const enteredCompleted = before.status !== 'completed' && status === 'completed';
        const leftCompleted = before.status === 'completed' && status !== 'completed';
        if (enteredCompleted || leftCompleted) {
          const delta = enteredCompleted ? 1 : -1;
          await tx.$executeRaw`
            UPDATE "technician_profiles"
            SET "completed_services_count" = GREATEST("completed_services_count" + ${delta}, 0)
            WHERE "id" = ${before.technicianId}::uuid
          `;
        }
      }
      await tx.serviceRequestStatusHistory.create({
        data: {
          serviceRequestId: id,
          fromStatus: before.status as never,
          toStatus: status as never,
          changedByUserId: null, // admin override (no user actor)
        },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: adminId,
          entityType: 'service_request',
          entityId: id,
          action: 'admin.service_request.override',
          beforeJson: { status: before.status } as never,
          afterJson: { status } as never,
        },
      });
      // WP-Notifications: preference-gated + Arabic copy (no English status
      // leak) + navigation payload. Same transaction as the override.
      await this.notifications.create(
        before.customerId,
        {
          ...requestStatusNotification(
            status as
              | 'pending'
              | 'accepted'
              | 'on_the_way'
              | 'in_progress'
              | 'completed'
              | 'cancelled',
          ),
          dataJson: { serviceRequestId: id, status },
        },
        tx,
      );
      return { id, status } as const;
    });
    if (result === 'not-found') {
      throw new NotFoundException('Service request not found');
    }
    if (result === 'unchanged') {
      throw new ConflictException('Service request already in this status');
    }
    if (result === 'forbidden') {
      throw new ConflictException(
        'Terminal or reserved status change is not allowed; rejected requests reopen only through the Super Admin reopen flow',
      );
    }
    if (result === 'stale') {
      throw new ConflictException('Service request changed concurrently');
    }
    return result;
  }

  /**
   * SUPER ADMIN exceptional reopen of a REJECTED request.
   *
   * Approved Phase C rules:
   * - the SAME request id, technician, conversation, and history are kept —
   *   nothing is reassigned or duplicated;
   * - the ONLY transition is rejected → pending
   *   (cancelled/completed can never be reopened);
   * - a reason is REQUIRED and recorded with the admin actor, action, and
   *   audit timestamp;
   * - atomic (`updateMany` guarded on rejected) so a racing write cannot be
   *   silently overwritten;
   * - both parties are notified in the same transaction.
   */
  async reopenServiceRequest(
    adminId: string,
    id: string,
    reason: string,
  ): Promise<Record<string, unknown>> {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 4 || trimmedReason.length > 500) {
      throw new ValidationException('A reopen reason is required', {
        reason: 'Provide the reopen reason (4–500 characters)',
      });
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const before = await tx.serviceRequest.findFirst({
        where: { id },
        select: { id: true, status: true, customerId: true, technicianId: true },
      });
      if (before === null) {
        return 'not-found' as const;
      }
      if (!canReopen(before.status as LifecycleStatus)) {
        return 'invalid-state' as const;
      }
      const updated = await tx.serviceRequest.updateMany({
        where: { id, status: 'rejected' as never },
        data: { status: 'pending' as never },
      });
      if (updated.count === 0) {
        return 'stale' as const;
      }
      await tx.serviceRequestStatusHistory.create({
        data: {
          serviceRequestId: id,
          fromStatus: 'rejected' as never,
          toStatus: 'pending' as never,
          changedByUserId: null, // Super Admin action, audited below
          note: trimmedReason,
        },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: adminId,
          entityType: 'service_request',
          entityId: id,
          action: 'admin.service_request.reopen',
          beforeJson: {
            status: 'rejected',
            technicianId: before.technicianId,
          } as never,
          afterJson: {
            status: 'pending',
            technicianId: before.technicianId,
            reason: trimmedReason,
          } as never,
        },
      });
      if (before.technicianId !== null) {
        const technician = await tx.technicianProfile.findFirst({
          where: { id: before.technicianId },
          select: { userId: true },
        });
        if (technician !== null) {
          await this.notifications.create(
            technician.userId,
            {
              ...requestReopenedNotification('technician'),
              dataJson: { serviceRequestId: id, status: 'pending' },
            },
            tx,
          );
        }
      }
      await this.notifications.create(
        before.customerId,
        {
          ...requestReopenedNotification('customer'),
          dataJson: { serviceRequestId: id, status: 'pending' },
        },
        tx,
      );
      return {
        id,
        status: 'pending',
        technicianId: before.technicianId,
      } as const;
    });
    if (result === 'not-found') {
      throw new NotFoundException('Service request not found');
    }
    if (result === 'invalid-state') {
      throw new ConflictException('Only a rejected request can be reopened');
    }
    if (result === 'stale') {
      throw new ConflictException('Service request changed concurrently');
    }
    return result;
  }

  /**
   * Admin technician assignment (WP-Admin-03, docs/09 §10).
   *
   * Rules (no new lifecycle states, no silent overrides):
   * - the request must exist (404) and be `pending` (409 otherwise —
   *   assigned/active requests move through the lifecycle, and the
   *   status-override route stays the only other admin write);
   * - the technician profile must exist (404) and be `verified`
   *   (409 otherwise — unverified/suspended technicians are never
   *   assigned by the platform);
   * - the write is atomic (`updateMany` guarded on pending): a racing
   *   transition surfaces as 409, never a silent overwrite;
   * - audited + both parties notified in the same transaction.
   */
  async assignServiceRequest(
    adminId: string,
    id: string,
    technicianId: string,
  ): Promise<Record<string, unknown>> {
    const technician = await this.prisma.technicianProfile.findFirst({
      where: { id: technicianId },
      select: { id: true, userId: true, displayName: true, verificationStatus: true },
    });
    if (technician === null) {
      throw new NotFoundException('Technician not found');
    }
    if (technician.verificationStatus !== 'verified') {
      throw new ConflictException('Technician is not verified');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const before = await tx.serviceRequest.findFirst({
        where: { id },
        select: { id: true, status: true, customerId: true, technicianId: true },
      });
      if (before === null) {
        return 'not-found' as const;
      }
      if (before.status !== 'pending') {
        return 'invalid-state' as const;
      }
      if (before.technicianId === technicianId) {
        return 'unchanged' as const;
      }
      const updated = await tx.serviceRequest.updateMany({
        where: { id, status: 'pending' },
        data: { technicianId },
      });
      if (updated.count === 0) {
        return 'stale' as const;
      }
      await tx.auditLog.create({
        data: {
          actorAdminId: adminId,
          entityType: 'service_request',
          entityId: id,
          action: 'admin.service_request.assign',
          beforeJson: { technicianId: before.technicianId } as never,
          afterJson: { technicianId } as never,
        },
      });
      await this.notifications.create(
        technician.userId,
        {
          ...requestAssignedNotification('technician'),
          dataJson: { serviceRequestId: id, technicianId },
        },
        tx,
      );
      await this.notifications.create(
        before.customerId,
        {
          ...requestAssignedNotification('customer'),
          dataJson: { serviceRequestId: id, technicianId },
        },
        tx,
      );
      return { id, status: 'pending', technicianId } as const;
    });
    if (result === 'not-found') {
      throw new NotFoundException('Service request not found');
    }
    if (result === 'invalid-state') {
      throw new ConflictException('Only pending requests can be assigned');
    }
    if (result === 'unchanged') {
      throw new ConflictException('Technician already assigned to this request');
    }
    if (result === 'stale') {
      throw new ConflictException('Service request changed concurrently');
    }
    return result;
  }

  // --- Review moderation ---------------------------------------------------

  async listReviews(query: {
    page: number;
    limit: number;
  }): Promise<{ items: Array<Record<string, unknown>>; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit } = query;
    const where: Prisma.ReviewWhereInput = {};
    const [total, rows] = await Promise.all([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          serviceRequest: { select: { id: true, status: true } },
          technician: { select: { id: true, displayName: true } },
          tagAssignments: { select: { tag: { select: { labelAr: true } } } },
        },
      }),
    ]);
    return { items: rows, meta: buildPageMeta(page, limit, total) };
  }

  /**
   * Review removal (docs/09 §11, WP-Admin-04). The model has no
   * moderation/hidden state, so removal is a hard delete — and therefore
   * requires a review reason, stored in the audit trail. Derived
   * technician metrics are recomputed from the remaining reviews.
   */
  async removeReview(
    adminId: string,
    reviewId: string,
    reason: string,
  ): Promise<Record<string, unknown>> {
    const trimmedReason = reason.trim();
    return this.prisma
      .$transaction(async (tx) => {
        const review = await tx.review.findFirst({
          where: { id: reviewId },
          select: { id: true, technicianId: true, rating: true },
        });
        if (review === null) {
          return 'not-found' as const;
        }
        await tx.review.delete({ where: { id: reviewId } });
        // Recompute derived metrics (docs/06 §27).
        const ratings = await tx.review.findMany({
          where: { technicianId: review.technicianId },
          select: { rating: true },
        });
        const count = ratings.length;
        const average = count === 0 ? 0 : ratings.reduce((s, r) => s + r.rating, 0) / count;
        await tx.technicianProfile.update({
          where: { id: review.technicianId },
          data: {
            ratingAverage: count === 0 ? null : Math.round(average * 100) / 100,
            ratingCount: count,
          },
        });
        await tx.auditLog.create({
          data: {
            actorAdminId: adminId,
            entityType: 'review',
            entityId: reviewId,
            action: 'admin.review.remove',
            beforeJson: { rating: review.rating } as never,
            afterJson: { removed: true, reason: trimmedReason } as never,
          },
        });
        return { id: reviewId, removed: true } as const;
      })
      .then((r) => {
        if (r === 'not-found') {
          throw new NotFoundException('Review not found');
        }
        return r as Record<string, unknown>;
      });
  }

  // --- Audit log read (docs/09 §17) ----------------------------------------

  async listAuditLogs(query: {
    page: number;
    limit: number;
    entityType?: string;
  }): Promise<{ items: Array<Record<string, unknown>>; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit } = query;
    const where: Prisma.AuditLogWhereInput =
      query.entityType !== undefined ? { entityType: query.entityType } : {};
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          actorUserId: true,
          actorAdminId: true,
          entityType: true,
          entityId: true,
          action: true,
          beforeJson: true,
          afterJson: true,
          createdAt: true,
        },
      }),
    ]);
    return { items: rows, meta: buildPageMeta(page, limit, total) };
  }

  // --- Dashboard metrics (docs/09 §4) --------------------------------------

  async metrics(): Promise<Record<string, unknown>> {
    const rows = await this.prisma.$queryRawUnsafe<MetricsRow[]>(METRICS_SQL);
    const row = rows[0];
    if (row === undefined) {
      // Fail closed like /ready: a degraded statement must not report zeros.
      throw new Error('metrics statement returned no row');
    }
    return {
      usersCount: row.usersCount,
      techniciansCount: row.techniciansCount,
      merchantsCount: row.merchantsCount,
      serviceRequests: {
        pending: row.pendingServiceRequests,
        active: row.activeServiceRequests,
        completed: row.completedServiceRequests,
        cancelled: row.cancelledServiceRequests,
      },
      activeSubscriptions: row.activeSubscriptions,
      verified: { technicians: row.verifiedTechnicians, merchants: row.verifiedMerchants },
    };
  }
}
