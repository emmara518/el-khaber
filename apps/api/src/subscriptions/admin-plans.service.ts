/**
 * ADMIN plan-management service (docs/08_SUBSCRIPTIONS.md §17,
 * docs/09_ADMIN.md §12). Complements the existing grant/payment admin
 * surfaces: plan catalogue management (name/price/interval/status/sort),
 * plan-entitlement attach/detach (`plan_entitlements` join, optional
 * limit_value), and the active-subscriptions view.
 *
 * Everything is server-authoritative, state-guarded, and audited with
 * before/after in ONE transaction. Pricing VALUES are never invented
 * here — this surface only applies what the OWNER decides.
 */

import { buildPageMeta } from '@khabir/shared-types';
import { Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { ConflictException, isUniqueConstraintError } from '../common/errors';
import { PrismaService } from '../database/prisma.service';

import type { AdminPlanEntitlementAttachInput, AdminPlanUpdateInput } from './admin-plans.schema';
import type { Prisma, SubscriptionStatus } from '@prisma/client';

const PLAN_MANAGE_SELECT = {
  id: true,
  role: true,
  code: true,
  nameAr: true,
  nameEn: true,
  billingInterval: true,
  price: true,
  currency: true,
  isActive: true,
  sortOrder: true,
  entitlements: {
    orderBy: [{ entitlement: { nameAr: 'asc' as const } }],
    select: {
      limitValue: true,
      entitlement: { select: { id: true, code: true, nameAr: true, featureGroup: true } },
    },
  },
} satisfies Prisma.SubscriptionPlanSelect;

type PlanManageRow = Prisma.SubscriptionPlanGetPayload<{ select: typeof PLAN_MANAGE_SELECT }>;

function planToDto(row: PlanManageRow): Record<string, unknown> {
  return {
    id: row.id,
    role: row.role,
    code: row.code,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    billingInterval: row.billingInterval,
    price: Number(row.price),
    currency: row.currency,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    entitlements: (row.entitlements ?? []).map((link) => ({
      id: link.entitlement.id,
      code: link.entitlement.code,
      nameAr: link.entitlement.nameAr,
      featureGroup: link.entitlement.featureGroup,
      limitValue: link.limitValue,
    })),
  };
}

/** Editable columns mirrored for the audit before/after snapshot. */
function planAuditSnapshot(row: {
  nameAr: string;
  nameEn: string | null;
  price: Prisma.Decimal;
  currency: string;
  billingInterval: string;
  isActive: boolean;
  sortOrder: number;
}): Record<string, unknown> {
  return {
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    price: Number(row.price),
    currency: row.currency,
    billingInterval: row.billingInterval,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

const SUBSCRIPTION_ADMIN_SELECT = {
  id: true,
  status: true,
  startedAt: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
  renewalEnabled: true,
  cancelledAt: true,
  createdAt: true,
  user: { select: { id: true, email: true, phone: true, role: true, status: true } },
  plan: {
    select: {
      id: true,
      code: true,
      nameAr: true,
      nameEn: true,
      role: true,
      price: true,
      currency: true,
      billingInterval: true,
      isActive: true,
    },
  },
} satisfies Prisma.SubscriptionSelect;

type SubscriptionAdminRow = Prisma.SubscriptionGetPayload<{ select: typeof SUBSCRIPTION_ADMIN_SELECT }>;

function subscriptionToDto(row: SubscriptionAdminRow): Record<string, unknown> {
  return {
    id: row.id,
    status: row.status,
    startedAt: row.startedAt.toISOString(),
    currentPeriodStart: row.currentPeriodStart.toISOString(),
    currentPeriodEnd: row.currentPeriodEnd.toISOString(),
    renewalEnabled: row.renewalEnabled,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    user: {
      id: row.user.id,
      email: row.user.email,
      phone: row.user.phone,
      role: row.user.role,
      status: row.user.status,
    },
    plan: {
      id: row.plan.id,
      code: row.plan.code,
      nameAr: row.plan.nameAr,
      nameEn: row.plan.nameEn,
      role: row.plan.role,
      price: Number(row.plan.price),
      currency: row.plan.currency,
      billingInterval: row.plan.billingInterval,
      isActive: row.plan.isActive,
    },
  };
}

@Injectable()
export class AdminPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Full plan catalogue for management: EVERY role and status (the
   * grant picker's GET /admin/plans stays active-only on purpose —
   * inactive plans can never be granted).
   */
  async adminListPlanCatalog(): Promise<Array<Record<string, unknown>>> {
    const rows = await this.prisma.subscriptionPlan.findMany({
      orderBy: [{ role: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }],
      select: PLAN_MANAGE_SELECT,
    });
    return rows.map(planToDto);
  }

  /**
   * PATCH /admin/plans/:id — applies the owner's decision for any
   * editable column. One transaction: read → update → audit(before/after);
   * the catalogue read (with entitlements) re-runs after the commit.
   */
  async adminUpdatePlan(
    adminId: string,
    planId: string,
    input: AdminPlanUpdateInput,
  ): Promise<Record<string, unknown>> {
    const exists = await this.prisma.$transaction(async (tx) => {
      const before = await tx.subscriptionPlan.findFirst({
        where: { id: planId },
        select: {
          id: true,
          role: true,
          code: true,
          nameAr: true,
          nameEn: true,
          billingInterval: true,
          price: true,
          currency: true,
          isActive: true,
          sortOrder: true,
        },
      });
      if (before === null) {
        return false;
      }
      await tx.subscriptionPlan.update({
        where: { id: planId },
        data: {
          ...(input.name_ar !== undefined ? { nameAr: input.name_ar } : {}),
          ...(input.name_en !== undefined ? { nameEn: input.name_en } : {}),
          ...(input.price !== undefined ? { price: input.price } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.billing_interval !== undefined ? { billingInterval: input.billing_interval } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
          ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
        },
        select: { id: true },
      });
      await this.audit.log(
        {
          actorAdminId: adminId,
          entityType: 'subscription_plan',
          entityId: planId,
          action: 'admin.plan.updated',
          before: planAuditSnapshot(before),
          after: {
            nameAr: input.name_ar ?? before.nameAr,
            nameEn: input.name_en !== undefined ? input.name_en : before.nameEn,
            price: input.price ?? Number(before.price),
            currency: input.currency ?? before.currency,
            billingInterval: input.billing_interval ?? before.billingInterval,
            isActive: input.is_active ?? before.isActive,
            sortOrder: input.sort_order ?? before.sortOrder,
          },
        },
        tx,
      );
      return true;
    });
    if (!exists) {
      throw new NotFoundException('Plan not found');
    }
    const updated = await this.prisma.subscriptionPlan.findFirst({
      where: { id: planId },
      select: PLAN_MANAGE_SELECT,
    });
    if (updated === null) {
      throw new NotFoundException('Plan not found');
    }
    return planToDto(updated);
  }

  /**
   * Attach an entitlement to a plan (`plan_entitlements`, optional
   * numeric limit). Only ACTIVE entitlements attach — an inactive one
   * can never become effective, so attaching it would be a silent no-op
   * (mirrors the manual-grant rule). Duplicate attach → 409.
   */
  async adminAttachPlanEntitlement(
    adminId: string,
    planId: string,
    input: AdminPlanEntitlementAttachInput,
  ): Promise<Record<string, unknown>> {
    // Latency chain (perf-remediation): plan, entitlement, and existing-link
    // lookups are independent reads — one concurrent roundtrip instead of
    // three sequential ones; the canonical error precedence is unchanged.
    const [plan, entitlement, existing] = await Promise.all([
      this.prisma.subscriptionPlan.findFirst({
        where: { id: planId },
        select: { id: true, code: true },
      }),
      this.prisma.entitlement.findFirst({
        where: { id: input.entitlement_id },
        select: { id: true, code: true, nameAr: true, isActive: true },
      }),
      this.prisma.planEntitlement.findFirst({
        where: { planId, entitlementId: input.entitlement_id },
        select: { planId: true },
      }),
    ]);
    if (plan === null) {
      throw new NotFoundException('Plan not found');
    }
    if (entitlement === null) {
      throw new NotFoundException('Entitlement not found');
    }
    if (!entitlement.isActive) {
      throw new ConflictException('Entitlement is not active');
    }
    if (existing !== null) {
      throw new ConflictException('Entitlement is already attached to this plan');
    }
    let created: { limitValue: number | null };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const link = await tx.planEntitlement.create({
          data: {
            planId,
            entitlementId: input.entitlement_id,
            ...(input.limit_value !== undefined ? { limitValue: input.limit_value } : {}),
          },
          select: { limitValue: true },
        });
        await this.audit.log(
          {
            actorAdminId: adminId,
            entityType: 'plan_entitlement',
            entityId: planId,
            action: 'admin.plan.entitlement.attached',
            after: {
              planId,
              planCode: plan.code,
              entitlementId: input.entitlement_id,
              code: entitlement.code,
              limitValue: input.limit_value ?? null,
            },
          },
          tx,
        );
        return link;
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('Entitlement is already attached to this plan');
      }
      throw error;
    }
    return {
      planId,
      entitlementId: input.entitlement_id,
      code: entitlement.code,
      limitValue: created.limitValue,
    };
  }

  /** Detach an entitlement from a plan (audited; missing link → 404). */
  async adminDetachPlanEntitlement(
    adminId: string,
    planId: string,
    entitlementId: string,
  ): Promise<Record<string, unknown>> {
    const plan = await this.prisma.subscriptionPlan.findFirst({
      where: { id: planId },
      select: { id: true, code: true },
    });
    if (plan === null) {
      throw new NotFoundException('Plan not found');
    }
    const deleted = await this.prisma.$transaction(async (tx) => {
      const link = await tx.planEntitlement.findFirst({
        where: { planId, entitlementId },
        select: { limitValue: true, entitlement: { select: { code: true } } },
      });
      if (link === null) {
        return null;
      }
      await tx.planEntitlement.deleteMany({ where: { planId, entitlementId } });
      await this.audit.log(
        {
          actorAdminId: adminId,
          entityType: 'plan_entitlement',
          entityId: planId,
          action: 'admin.plan.entitlement.detached',
          before: {
            planId,
            planCode: plan.code,
            entitlementId,
            code: link.entitlement.code,
            limitValue: link.limitValue,
          },
        },
        tx,
      );
      return link;
    });
    if (deleted === null) {
      throw new NotFoundException('Entitlement is not attached to this plan');
    }
    return { planId, entitlementId, code: deleted.entitlement.code };
  }

  /**
   * GET /admin/subscriptions — paginated view joining user + plan.
   * The lifecycle is evaluated on read (WP-7 D6): overdue actives are
   * PERSISTED as expired first, so the admin view never shows an
   * ineffective subscription as active. No scheduler.
   */
  async adminListSubscriptions(
    status: SubscriptionStatus | undefined,
    query: { page: number; limit: number },
  ): Promise<{ items: Array<Record<string, unknown>>; meta: ReturnType<typeof buildPageMeta> }> {
    // Persist expiry for overdue actives (same rule as user reads).
    await this.prisma.subscription.updateMany({
      where: { status: 'active', currentPeriodEnd: { lte: new Date() } },
      data: { status: 'expired' },
    });
    const { page, limit } = query;
    const where: Prisma.SubscriptionWhereInput =
      status !== undefined ? { status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.subscription.count({ where }),
      this.prisma.subscription.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SUBSCRIPTION_ADMIN_SELECT,
      }),
    ]);
    return { items: rows.map(subscriptionToDto), meta: buildPageMeta(page, limit, total) };
  }
}
