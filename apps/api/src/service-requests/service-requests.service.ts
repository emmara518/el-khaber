/**
 * Service Request lifecycle service (Task 10F).
 * Source: docs/07_API.md §7, §13, §22; docs/06_DATABASE.md §11–§13;
 * Task 10F CTO rules.
 *
 * Concurrency model (§21): every mutation is a SINGLE atomic
 * `updateMany` whose `where` clause carries the expected current status
 * AND the actor scope. The loser of a race receives count=0 → canonical
 * conflict/stale handling with no second mutation. Status write and
 * history record always happen in the same transaction (§22).
 *
 * Ownership (§7): the customer id and technician id come from the
 * verified JWT (request.user) — never from the payload. Cross-account
 * access returns the same 404 as a missing request.
 */

import { buildPageMeta } from '@khabir/shared-types';
import { Injectable } from '@nestjs/common';

import {
  ForbiddenException,
  InvalidStateTransitionException,
  NotFoundException,
} from '../common/errors';
import { PrismaService } from '../database/prisma.service';
import { requestStatusNotification } from '../notifications/notification-events';
import { NotificationsService } from '../notifications/notifications.service';

import { rulesFor, type TransitionAction } from './request-state';

import type { ServiceRequestDto, ServiceRequestSummaryDto } from '@khabir/shared-types';
import type { CreateServiceRequestInput, ServiceRequestListQuery } from '@khabir/shared-validation';
import type { Prisma } from '@prisma/client';

const HISTORY_BOUND = 50;

const SUMMARY_SELECT = {
  id: true,
  status: true,
  problemTitle: true,
  problemDescription: true,
  applianceCategoryId: true,
  serviceId: true,
  faultId: true,
  technicianId: true,
  scheduledAt: true,
  createdAt: true,
  updatedAt: true,
  // Job location summary (list enrichment). The list is already role-scoped
  // (customer owner / targeted-assigned technician), so including the
  // location in the summary is authorized and removes the client's
  // per-row detail waterfall (N+1).
  location: { select: { label: true, addressText: true, city: true } },
} satisfies Prisma.ServiceRequestSelect;

const DETAIL_SELECT = {
  ...SUMMARY_SELECT,
  acceptedAt: true,
  startedAt: true,
  completedAt: true,
  cancelledAt: true,
  location: {
    select: {
      label: true,
      addressText: true,
      city: true,
      region: true,
      latitude: true,
      longitude: true,
    },
  },
} satisfies Prisma.ServiceRequestSelect;

type SummaryRow = Prisma.ServiceRequestGetPayload<{ select: typeof SUMMARY_SELECT }>;
type DetailRow = Prisma.ServiceRequestGetPayload<{ select: typeof DETAIL_SELECT }>;

function toSummaryDto(row: SummaryRow): ServiceRequestSummaryDto {
  return {
    ...row,
    location: {
      label: row.location.label,
      addressText: row.location.addressText,
      city: row.location.city,
    },
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDetailDto(row: DetailRow): Omit<ServiceRequestDto, 'history'> {
  return {
    id: row.id,
    status: row.status,
    problemTitle: row.problemTitle,
    problemDescription: row.problemDescription,
    applianceCategoryId: row.applianceCategoryId,
    serviceId: row.serviceId,
    faultId: row.faultId,
    technicianId: row.technicianId,
    location: {
      label: row.location.label,
      addressText: row.location.addressText,
      city: row.location.city,
      region: row.location.region,
      // Label-only locations (legacy rows or technician-entered district
      // names) have no coordinates. Never coerce NULL to (0,0): the client
      // must fall back to the text address instead of the Gulf of Guinea.
      latitude: row.location.latitude === null ? null : Number(row.location.latitude),
      longitude: row.location.longitude === null ? null : Number(row.location.longitude),
    },
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface RequestUserRef {
  id: string;
  role: 'customer' | 'technician' | 'merchant';
}

@Injectable()
export class ServiceRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Customer create (docs/07_API.md §7)
  // ---------------------------------------------------------------------------

  async create(customerId: string, input: CreateServiceRequestInput): Promise<ServiceRequestDto> {
    // Referential validation with explicit, ownership-aware lookups. A
    // non-existent or non-owned reference is a 404 — never a raw FK error.
    // Latency chain (perf-remediation): the five reference reads are
    // independent (each filters on values from the request payload, never
    // on another lookup's result), so they run in ONE concurrent
    // roundtrip instead of back-to-back; the canonical error precedence
    // below is unchanged (technician → location → category → service →
    // fault), and service/fault are still only queried when provided.
    const [technician, location, category, service, fault] = await Promise.all([
      this.prisma.technicianProfile.findFirst({
        where: { id: input.technician_id, verificationStatus: 'verified' },
        select: { id: true, userId: true },
      }),
      this.prisma.location.findFirst({
        where: { id: input.location_id, userId: customerId },
        select: { id: true },
      }),
      this.prisma.applianceCategory.findFirst({
        where: { id: input.appliance_category_id },
        select: { id: true },
      }),
      input.service_id !== undefined
        ? this.prisma.service.findFirst({
            where: { id: input.service_id, applianceCategoryId: input.appliance_category_id },
            select: { id: true },
          })
        : Promise.resolve(null),
      input.fault_id !== undefined
        ? this.prisma.fault.findFirst({
            where: { id: input.fault_id, applianceCategoryId: input.appliance_category_id },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);
    if (technician === null) {
      throw new NotFoundException('Technician not found');
    }
    if (location === null) {
      // Ownership + existence in one check (IDOR-safe).
      throw new NotFoundException('Location not found');
    }
    if (category === null) {
      throw new NotFoundException('Appliance category not found');
    }
    if (service === null && input.service_id !== undefined) {
      throw new NotFoundException('Service not found');
    }
    if (fault === null && input.fault_id !== undefined) {
      throw new NotFoundException('Fault not found');
    }

    // Latency chain (perf-remediation): the create selects the FULL detail
    // projection and the history insert returns its own row, so the
    // former post-transaction `detail()` re-read is replaced by in-memory
    // assembly — identical DTO (the created request is by definition
    // visible to its creating customer, and its history is exactly the
    // one entry created here).
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.serviceRequest.create({
        data: {
          customerId,
          technicianId: input.technician_id,
          applianceCategoryId: input.appliance_category_id,
          serviceId: input.service_id,
          faultId: input.fault_id,
          status: 'pending',
          problemTitle: input.problem_title,
          problemDescription: input.problem_description,
          locationId: input.location_id,
          scheduledAt: input.scheduled_at,
        },
        select: DETAIL_SELECT,
      });
      const historyRow = await tx.serviceRequestStatusHistory.create({
        data: {
          serviceRequestId: row.id,
          fromStatus: null,
          toStatus: 'pending',
          changedByUserId: customerId,
        },
        select: { id: true, createdAt: true },
      });
      // Business event → persisted notification, same transaction (WP-2A):
      // the targeted technician's USER account (derived from the request's
      // own relationship, never client input) is notified of the new
      // pending request. Reuses the existing `request_status` type and the
      // existing `pending` content — no new taxonomy or copy is invented.
      // WP-Notifications: navigation payload carries the request id only.
      await this.notifications.create(
        technician.userId,
        {
          ...requestStatusNotification('pending'),
          dataJson: { serviceRequestId: row.id, status: 'pending' },
        },
        tx,
      );
      return { row, historyRow };
    });

    return {
      ...toDetailDto(created.row),
      history: [
        {
          id: created.historyRow.id,
          fromStatus: null,
          toStatus: 'pending' as const,
          changedByUserId: customerId,
          createdAt: created.historyRow.createdAt.toISOString(),
        },
      ],
    };
  }

  // ---------------------------------------------------------------------------
  // Lists (role-scoped)
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Technician read scoping (list/detail)
  // ---------------------------------------------------------------------------

  // NOTE (perf-remediation): the technician read paths scope directly via the
  // relation filter `technician: { userId }` (see `list`/`detail`) — the
  // former resolveTechnicianProfileId pre-lookup added a sequential
  // roundtrip before every count/findMany/findFirst. The mutation path
  // (technicianTransition) keeps its own lookup because it must re-check
  // verificationStatus on every technician action.

  async list(
    user: RequestUserRef,
    query: ServiceRequestListQuery,
  ): Promise<{ items: ServiceRequestSummaryDto[]; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit, status } = query;

    if (user.role === 'technician') {
      // Latency chain (perf-remediation): the technician scope used to be
      // resolved by a sequential profile lookup (technician_profiles by
      // user_id) BEFORE count/findMany — two sequential roundtrips per list
      // call. `service_requests.technician_id` references technician_profiles
      // and user_id is UNIQUE, so the relation filter `technician: { userId }`
      // matches exactly the same requests with the count/findMany pair in a
      // single roundtrip. An account without a technician profile matches
      // nothing (total=0, empty items) — the same observable response as the
      // previous early return, at the cost of one cheap no-match query.
      const where: Prisma.ServiceRequestWhereInput =
        status === undefined
          ? {
              OR: [
                { status: 'pending', technician: { userId: user.id } },
                { technician: { userId: user.id }, status: { not: 'pending' } },
              ],
            }
          : { status, technician: { userId: user.id } };
      return this.listWhere(page, limit, where);
    }

    const where: Prisma.ServiceRequestWhereInput = {
      customerId: user.id,
      ...(status !== undefined ? { status } : {}),
    };
    return this.listWhere(page, limit, where);
  }

  private async listWhere(
    page: number,
    limit: number,
    where: Prisma.ServiceRequestWhereInput,
  ): Promise<{ items: ServiceRequestSummaryDto[]; meta: ReturnType<typeof buildPageMeta> }> {
    const [total, rows] = await Promise.all([
      this.prisma.serviceRequest.count({ where }),
      this.prisma.serviceRequest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SUMMARY_SELECT,
      }),
    ]);
    return { items: rows.map(toSummaryDto), meta: buildPageMeta(page, limit, total) };
  }

  // ---------------------------------------------------------------------------
  // Detail (role-scoped projections, §14)
  // ---------------------------------------------------------------------------

  async detail(user: RequestUserRef, id: string): Promise<ServiceRequestDto> {
    let scope: Prisma.ServiceRequestWhereInput;
    if (user.role === 'customer') {
      scope = { id, customerId: user.id };
    } else if (user.role === 'technician') {
      // Latency chain (perf-remediation): the same relation-filter scoping as
      // `list` — the sequential technician-profile lookup is folded into the
      // request query itself. Targeted (pending) or assigned (any state) are
      // both covered by the profile ownership; identical 404 otherwise.
      scope = { id, technician: { userId: user.id } };
    } else {
      throw new NotFoundException('Service request not found');
    }
    // Latency chain (perf-remediation): the history read depends only on the
    // request id, not on the scope-filtered row, so both queries run in one
    // parallel roundtrip (same wall time as either alone on a cross-region
    // link). A not-visible request still returns the identical 404 — the
    // concurrent history read never leaves the server, so cross-account
    // access stays indistinguishable from a missing request.
    const [row, history] = await Promise.all([
      this.prisma.serviceRequest.findFirst({
        where: scope,
        select: DETAIL_SELECT,
      }),
      this.prisma.serviceRequestStatusHistory.findMany({
        where: { serviceRequestId: id },
        orderBy: { createdAt: 'asc' },
        take: HISTORY_BOUND,
        select: {
          id: true,
          fromStatus: true,
          toStatus: true,
          changedByUserId: true,
          createdAt: true,
        },
      }),
    ]);
    if (row === null) {
      // Cross-account access is indistinguishable from a missing request.
      throw new NotFoundException('Service request not found');
    }
    return {
      ...toDetailDto(row),
      history: history.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() })),
    };
  }

  // ---------------------------------------------------------------------------
  // Atomic transitions (§4, §9–§11, §21, §22)
  // ---------------------------------------------------------------------------

  /**
   * Server-authoritative recipient for a service-request transition
   * (Task 10M §8). The counterparty is derived from the request's own
   * relationships — never from client input:
   *   - a TECHNICIAN action notifies the request's customer;
   *   - a CUSTOMER action (cancel) notifies the assigned technician's USER
   *     account (`service_requests.technician_id` references the technician
   *     PROFILE).
   * Returns null when no counterparty account exists.
   */
  private async resolveCounterparty(
    tx: Prisma.TransactionClient,
    actor: RequestUserRef,
    id: string,
  ): Promise<string | null> {
    const row = await tx.serviceRequest.findFirst({
      where: { id },
      select: { customerId: true, technicianId: true },
    });
    if (row === null) {
      return null;
    }
    if (actor.role === 'technician') {
      return row.customerId;
    }
    if (row.technicianId === null) {
      return null;
    }
    const profile = await tx.technicianProfile.findFirst({
      where: { id: row.technicianId },
      select: { userId: true },
    });
    return profile?.userId ?? null;
  }

  /**
   * Applies ONE atomic transition: `updateMany` carries the expected
   * current status + actor scope, so the winner of any race is decided by
   * PostgreSQL row locking. count=0 means either the request is not
   * visible to this actor (404) or the status has moved on (409 stale).
   * Status write + history record + counterparty notification share one
   * transaction: a stale/duplicate action mutates nothing and therefore
   * can never emit a phantom notification (Task 10M §11).
   */
  private async transition(
    actor: RequestUserRef,
    action: TransitionAction,
    id: string,
    scope: Prisma.ServiceRequestWhereInput,
  ): Promise<ServiceRequestDto> {
    const rules = rulesFor(actor.role, action);
    if (rules.length === 0) {
      throw new InvalidStateTransitionException();
    }

    for (const rule of rules) {
      const result = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.serviceRequest.updateMany({
          where: { id, ...scope, status: rule.from as never },
          data: {
            // `rejected` is an approved lifecycle value; the generated client
            // knows it only after the pending migration + `prisma generate`.
            status: rule.to as never,
            ...(rule.stamp !== undefined ? { [rule.stamp]: new Date() } : {}),
          },
        });
        if (updated.count === 0) {
          return 'no-match' as const;
        }
        if (rule.to === 'completed') {
          const completed = await tx.serviceRequest.findUnique({
            where: { id },
            select: { technicianId: true },
          });
          if (completed?.technicianId !== null && completed?.technicianId !== undefined) {
            await tx.$executeRaw`
              UPDATE "technician_profiles"
              SET "completed_services_count" = "completed_services_count" + 1
              WHERE "id" = ${completed.technicianId}::uuid
            `;
          }
        }
        await tx.serviceRequestStatusHistory.create({
          data: {
            serviceRequestId: id,
            fromStatus: rule.from as never,
            toStatus: rule.to as never,
            changedByUserId: actor.id,
          },
        });
        // Business event → persisted notification, same transaction.
        const recipientId = await this.resolveCounterparty(tx, actor, id);
        if (recipientId !== null) {
          await this.notifications.create(
            recipientId,
            {
              ...requestStatusNotification(rule.to),
              dataJson: { serviceRequestId: id, status: rule.to },
            },
            tx,
          );
        }
        return 'applied' as const;
      });
      if (result === 'applied') {
        return this.detail(actor, id);
      }
    }

    // No rule matched: distinguish not-visible (404) from stale state (409
    // INVALID_STATE_TRANSITION — the canonical stale/competitor response).
    const exists = await this.prisma.serviceRequest.findFirst({
      where: { id, ...scope },
      select: { id: true, status: true },
    });
    if (exists === null) {
      throw new NotFoundException('Service request not found');
    }
    throw new InvalidStateTransitionException();
  }

  async accept(user: RequestUserRef, id: string): Promise<ServiceRequestDto> {
    return this.technicianTransition(user, 'accept', id);
  }

  /**
   * Technician transitions act on the technician PROFILE id (the request's
   * `technician_id` FK). Accounts without a technician profile have no
   * requests — identical 404.
   */
  private async technicianTransition(
    user: RequestUserRef,
    action: TransitionAction,
    id: string,
  ): Promise<ServiceRequestDto> {
    const profile = await this.prisma.technicianProfile.findFirst({
      where: { userId: user.id },
      select: { id: true, verificationStatus: true },
    });
    if (profile === null) {
      throw new NotFoundException('Service request not found');
    }
    // Verification is re-checked on every technician action so an admin
    // suspension takes effect immediately, including on work already
    // accepted by the technician.
    if (profile.verificationStatus !== 'verified') {
      throw new ForbiddenException('Technician verification is not active');
    }
    return this.transition(user, action, id, { id, technicianId: profile.id });
  }

  async reject(user: RequestUserRef, id: string): Promise<ServiceRequestDto> {
    return this.technicianTransition(user, 'reject', id);
  }

  async start(user: RequestUserRef, id: string): Promise<ServiceRequestDto> {
    return this.technicianTransition(user, 'start', id);
  }

  async complete(user: RequestUserRef, id: string): Promise<ServiceRequestDto> {
    return this.technicianTransition(user, 'complete', id);
  }

  async cancel(user: RequestUserRef, id: string): Promise<ServiceRequestDto> {
    return this.transition(user, 'cancel', id, { id, customerId: user.id });
  }
}
