/**
 * End-to-end tests for ADMIN plan management (docs/08_SUBSCRIPTIONS.md
 * §17, docs/09_ADMIN.md §12 + §19 enforced matrix).
 *
 * Covers: full plan catalogue view (all statuses), plan updates (name /
 * price / interval / sort order / activate-deactivate) with before/after
 * audit, plan-entitlement attach/detach with limits, the
 * active-subscriptions view (user + plan join, status filter, WP-7 D6
 * persisted expiry), validation failures, and the enforced role matrix
 * (super_admin + finance_admin manage; operations/support view
 * subscriptions; customer never passes the admin boundary).
 */

import { createRequire } from 'node:module';

import { Test } from '@nestjs/testing';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AppModule } from '../dist/app.module';
import { getConfig } from '../dist/config/app.config';

import { loginAdminMfaForFake, testAdminMfaFields } from './admin-mfa-test-util';
import { createFakePrisma, type FakePrismaClient } from './fake-prisma';

import type { INestApplication } from '@nestjs/common';

const requireCjs = createRequire(import.meta.url);
const { PrismaService } = requireCjs('../dist/database/prisma.service') as {
  PrismaService: new (...args: unknown[]) => unknown;
};
const { hashPassword } = requireCjs('../dist/auth/password') as {
  hashPassword: (p: string) => Promise<string>;
};

const PASSWORD = 'sup3rsecretP4ss';
const PLAN_BASIC = '99999999-0000-4000-8000-000000000001';
const PLAN_PLATINUM = '99999999-0000-4000-8000-000000000002';
const PLAN_TECH = '99999999-0000-4000-8000-000000000003';
const ENT_PRIORITY = '99999999-1000-4000-8000-000000000001';
const ENT_INACTIVE = '99999999-1000-4000-8000-000000000002';

interface Session {
  accessToken: string;
  userId: string;
}

describe('admin plan management e2e', () => {
  let app: INestApplication;
  let prisma: FakePrismaClient;

  beforeAll(async () => {
    const dbUrl = process.env['DATABASE_URL'] ?? '';
    if (/supabase\.com|supabase\.co/i.test(dbUrl)) {
      throw new Error(
        'E2E database safety: a real Supabase URL is configured. The e2e suite uses the in-memory FakePrismaClient and must NOT run against a real database.',
      );
    }
    process.env['NODE_ENV'] = 'test';
    process.env['PORT'] = '0';
    process.env['API_GLOBAL_PREFIX'] = 'api/v1';
    process.env['CORS_ORIGINS'] = '';
    process.env['DATABASE_URL'] = 'postgresql://test/test';
    process.env['DIRECT_URL'] = 'postgresql://test/test';
    process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-test-access-secret-32';
    process.env['JWT_ACCESS_TTL'] = '900';
    process.env['JWT_REFRESH_TTL'] = '2592000';
    process.env['JWT_ISSUER'] = 'khabir-api';
    process.env['JWT_AUDIENCE'] = 'khabir';
    process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-test-admin-secret-32';
    process.env['RATE_LIMIT_TTL'] = '60';
    process.env['RATE_LIMIT_MAX'] = '1000';
    process.env['AUTH_RATE_LIMIT_MAX'] = '1000';

    prisma = createFakePrisma();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(getConfig().globalPrefix);
    await app.init();
  });

  beforeEach(() => {
    prisma.users.length = 0;
    prisma.refreshTokens.length = 0;
    prisma.adminUsers.length = 0;
    prisma.adminRefreshTokens.length = 0;
    prisma.subscriptionPlans.length = 0;
    prisma.subscriptions.length = 0;
    prisma.planEntitlementRows.length = 0;
    prisma.entitlements.length = 0;
    prisma.entitlementGrantRows.length = 0;
    prisma.paymentMethodConfigs.length = 0;
    prisma.paymentSubmissionRows.length = 0;
    prisma.auditLogRows.length = 0;
    prisma.notificationRows.length = 0;

    prisma.subscriptionPlans.push(
      {
        id: PLAN_BASIC, role: 'customer', code: 'basic', nameAr: 'عادي', nameEn: 'Basic',
        billingInterval: 'monthly', price: 0, currency: 'EGP', isActive: false, sortOrder: 1,
      },
      {
        id: PLAN_PLATINUM, role: 'customer', code: 'platinum', nameAr: 'بلاتينيوم', nameEn: 'Platinum',
        billingInterval: 'monthly', price: 99, currency: 'EGP', isActive: true, sortOrder: 2,
      },
      {
        id: PLAN_TECH, role: 'technician', code: 'basic', nameAr: 'عادي', nameEn: null,
        billingInterval: 'monthly', price: 0, currency: 'EGP', isActive: false, sortOrder: 1,
      },
    );
    prisma.entitlements.push(
      {
        id: ENT_PRIORITY, code: 'priority_support', nameAr: 'دعم ذو أولوية',
        descriptionAr: null, featureGroup: 'support', isActive: true,
      },
      {
        id: ENT_INACTIVE, code: 'analytics_advanced', nameAr: 'تحليلات متقدمة',
        descriptionAr: null, featureGroup: 'analytics', isActive: false,
      },
    );
  });

  async function register(role: 'customer' | 'technician' | 'merchant', email: string): Promise<Session> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ role, email, password: PASSWORD })
      .expect(201);
    return { accessToken: res.body.data.accessToken, userId: res.body.data.user.id };
  }

  let adminIdSeq = 0;

  async function loginAdmin(role: string, email: string): Promise<Session> {
    // A UNIQUE id per login: the MFA challenge resolves the admin by id,
    // so sharing one id across concurrent fixture admins breaks verify.
    adminIdSeq += 1;
    const id = `66666666-6666-4666-8666-${String(adminIdSeq).padStart(12, '0')}`;
    prisma.adminUsers.push({
      id, email, passwordHash: await hashPassword(PASSWORD),
      role, status: 'active', ...testAdminMfaFields(), lastLoginAt: null, createdAt: new Date(), updatedAt: new Date(),
    });
    const session = await loginAdminMfaForFake(app, prisma, email, PASSWORD);
    return { accessToken: session.accessToken, userId: id };
  }

  const patchPlan = (token: string, id: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .patch(`/api/v1/admin/plans/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  describe('plan catalogue (GET /admin/plans/manage)', () => {
    it('lists EVERY plan (all roles and statuses) with attached entitlements', async () => {
      const admin = await loginAdmin('super_admin', 'p-cat-super@example.com');
      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/plans/manage')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(res.body.data).toHaveLength(3);
      const roles = new Set(res.body.data.map((p: { role: string }) => p.role));
      expect(roles.has('technician')).toBe(true);
      const inactive = res.body.data.find((p: { id: string }) => p.id === PLAN_BASIC);
      expect(inactive.isActive).toBe(false);
      expect(inactive.price).toBe(0);
      // Entitlements start empty (WP-7 D1: no seeded plan_entitlements rows).
      expect(inactive.entitlements).toEqual([]);
    });

    it('finance_admin may view; operations_admin is 403; anonymous is 401', async () => {
      const finance = await loginAdmin('finance_admin', 'p-cat-fin@example.com');
      await request(app.getHttpServer())
        .get('/api/v1/admin/plans/manage')
        .set('Authorization', `Bearer ${finance.accessToken}`)
        .expect(200);
      const ops = await loginAdmin('operations_admin', 'p-cat-ops@example.com');
      const denied = await request(app.getHttpServer())
        .get('/api/v1/admin/plans/manage')
        .set('Authorization', `Bearer ${ops.accessToken}`);
      expect(denied.status).toBe(403);
      const anon = await request(app.getHttpServer()).get('/api/v1/admin/plans/manage');
      expect(anon.status).toBe(401);
    });
  });

  describe('plan update (PATCH /admin/plans/:id)', () => {
    it('updates name/price/sort order and writes a before/after audit entry', async () => {
      const admin = await loginAdmin('super_admin', 'p-upd-super@example.com');
      const res = await patchPlan(admin.accessToken, PLAN_BASIC, {
        name_ar: 'عادي (محدث)',
        price: 49.5,
        sort_order: 5,
      }).expect(200);
      expect(res.body.data).toMatchObject({
        id: PLAN_BASIC,
        nameAr: 'عادي (محدث)',
        price: 49.5,
        sortOrder: 5,
        isActive: false,
        currency: 'EGP',
      });
      const audit = prisma.auditLogRows.find((a) => a.action === 'admin.plan.updated');
      expect(audit).toBeDefined();
      expect(audit?.entityType).toBe('subscription_plan');
      expect(audit?.entityId).toBe(PLAN_BASIC);
      expect(audit?.beforeJson).toMatchObject({ price: 0, nameAr: 'عادي', sortOrder: 1 });
      expect(audit?.afterJson).toMatchObject({ price: 49.5, nameAr: 'عادي (محدث)', sortOrder: 5 });
      expect(audit?.actorAdminId).toBe(admin.userId);
    });

    it('activates a plan — it then appears in the role plan list; deactivation hides it again', async () => {
      const admin = await loginAdmin('super_admin', 'p-act-super@example.com');
      const customer = await register('customer', 'p-act-cust@example.com');
      await patchPlan(admin.accessToken, PLAN_BASIC, { is_active: true }).expect(200);
      const plans = await request(app.getHttpServer())
        .get('/api/v1/subscription-plans')
        .set('Authorization', `Bearer ${customer.accessToken}`)
        .expect(200);
      expect(plans.body.data.map((p: { id: string }) => p.id)).toContain(PLAN_BASIC);

      await patchPlan(admin.accessToken, PLAN_BASIC, { is_active: false }).expect(200);
      const after = await request(app.getHttpServer())
        .get('/api/v1/subscription-plans')
        .set('Authorization', `Bearer ${customer.accessToken}`)
        .expect(200);
      expect(after.body.data.map((p: { id: string }) => p.id)).not.toContain(PLAN_BASIC);
    });

    it('clears name_en with null and accepts an explicit currency/billing_interval', async () => {
      const admin = await loginAdmin('super_admin', 'p-clear-super@example.com');
      const res = await patchPlan(admin.accessToken, PLAN_BASIC, {
        name_en: null,
        billing_interval: 'quarterly',
        currency: 'EGP',
      }).expect(200);
      expect(res.body.data.nameEn).toBeNull();
      expect(res.body.data.billingInterval).toBe('quarterly');
    });

    it('finance_admin may change pricing (docs/09 §19 "Change pricing")', async () => {
      const finance = await loginAdmin('finance_admin', 'p-price-fin@example.com');
      const res = await patchPlan(finance.accessToken, PLAN_BASIC, { price: 25 }).expect(200);
      expect(res.body.data.price).toBe(25);
    });

    it('operations_admin and support_admin are 403; customer is 401', async () => {
      const ops = await loginAdmin('operations_admin', 'p-upd-ops@example.com');
      const opsRes = await patchPlan(ops.accessToken, PLAN_BASIC, { price: 10 });
      expect(opsRes.status).toBe(403);
      const support = await loginAdmin('support_admin', 'p-upd-sup@example.com');
      const supportRes = await patchPlan(support.accessToken, PLAN_BASIC, { price: 10 });
      expect(supportRes.status).toBe(403);
      const customer = await register('customer', 'p-upd-cust@example.com');
      const customerRes = await patchPlan(customer.accessToken, PLAN_BASIC, { price: 10 });
      expect(customerRes.status).toBe(401);
      expect(customerRes.body.error.code).toBe('AUTH_REQUIRED');
    });

    it('rejects invalid payloads with 400 and writes NO audit', async () => {
      const admin = await loginAdmin('super_admin', 'p-valid-super@example.com');
      const auditsBefore = prisma.auditLogRows.length;
      const cases: Array<Record<string, unknown>> = [
        { price: -1 },
        { price: '49' },
        { price: 100000000 },
        { name_ar: '' },
        { name_ar: 'x'.repeat(256) },
        { sort_order: 1.5 },
        { sort_order: -2 },
        { billing_interval: 'Monthly!' },
        { billing_interval: '' },
        { currency: 'EGP!' },
        { is_active: 'yes' },
        {},
      ];
      for (const body of cases) {
        const res = await patchPlan(admin.accessToken, PLAN_BASIC, body);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
      expect(prisma.auditLogRows.length).toBe(auditsBefore);
    });

    it('returns 404 for an unknown plan id', async () => {
      const admin = await loginAdmin('super_admin', 'p-404-super@example.com');
      const res = await patchPlan(admin.accessToken, uid(), { price: 5 });
      expect(res.status).toBe(404);
    });
  });

  describe('plan entitlements (attach/detach)', () => {
    it('attaches an entitlement with a limit (audited), duplicates → 409', async () => {
      const admin = await loginAdmin('super_admin', 'p-att-super@example.com');
      const res = await request(app.getHttpServer())
        .post(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ entitlement_id: ENT_PRIORITY, limit_value: 10 })
        .expect(201);
      expect(res.body.data).toMatchObject({
        planId: PLAN_PLATINUM,
        entitlementId: ENT_PRIORITY,
        code: 'priority_support',
        limitValue: 10,
      });
      expect(prisma.planEntitlementRows).toHaveLength(1);
      const audit = prisma.auditLogRows.find((a) => a.action === 'admin.plan.entitlement.attached');
      expect(audit).toBeDefined();
      expect(audit?.afterJson).toMatchObject({ code: 'priority_support', limitValue: 10 });

      const dup = await request(app.getHttpServer())
        .post(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ entitlement_id: ENT_PRIORITY });
      expect(dup.status).toBe(409);

      // The catalogue view reflects the attachment with its limit.
      const catalog = await request(app.getHttpServer())
        .get('/api/v1/admin/plans/manage')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      const plan = catalog.body.data.find((p: { id: string }) => p.id === PLAN_PLATINUM);
      expect(plan.entitlements).toEqual([
        expect.objectContaining({ code: 'priority_support', limitValue: 10 }),
      ]);
    });

    it('refuses unknown plans/entitlements (404) and inactive entitlements (409)', async () => {
      const admin = await loginAdmin('super_admin', 'p-att-err@example.com');
      const unknownEnt = await request(app.getHttpServer())
        .post(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ entitlement_id: uid() });
      expect(unknownEnt.status).toBe(404);
      const inactiveEnt = await request(app.getHttpServer())
        .post(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ entitlement_id: ENT_INACTIVE });
      expect(inactiveEnt.status).toBe(409);
      const unknownPlan = await request(app.getHttpServer())
        .post(`/api/v1/admin/plans/${uid()}/entitlements`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ entitlement_id: ENT_PRIORITY });
      expect(unknownPlan.status).toBe(404);
      expect(prisma.planEntitlementRows).toHaveLength(0);
    });

    it('detaches (audited); a second detach is 404; the limit is recorded in the audit', async () => {
      const admin = await loginAdmin('super_admin', 'p-det-super@example.com');
      await request(app.getHttpServer())
        .post(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ entitlement_id: ENT_PRIORITY, limit_value: 3 })
        .expect(201);

      const res = await request(app.getHttpServer())
        .delete(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements/${ENT_PRIORITY}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(res.body.data).toMatchObject({ planId: PLAN_PLATINUM, code: 'priority_support' });
      expect(prisma.planEntitlementRows).toHaveLength(0);
      const audit = prisma.auditLogRows.find((a) => a.action === 'admin.plan.entitlement.detached');
      expect(audit).toBeDefined();
      expect(audit?.beforeJson).toMatchObject({ code: 'priority_support', limitValue: 3 });

      const again = await request(app.getHttpServer())
        .delete(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements/${ENT_PRIORITY}`)
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(again.status).toBe(404);
    });

    it('rejects a malformed entitlement_id param with 404 (UuidParamPipe)', async () => {
      const admin = await loginAdmin('super_admin', 'p-det-badid@example.com');
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/admin/plans/${PLAN_PLATINUM}/entitlements/not-a-uuid`)
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(res.status).toBe(404);
    });
  });

  describe('active subscriptions view (GET /admin/subscriptions)', () => {
    it('returns an empty paginated envelope when nothing exists', async () => {
      const admin = await loginAdmin('super_admin', 'p-subs-empty@example.com');
      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta).toMatchObject({ page: 1, total: 0, totalPages: 0 });
    });

    it('lists granted subscriptions joined to user + plan; active filter works', async () => {
      const admin = await loginAdmin('super_admin', 'p-subs-view@example.com');
      const customer = await register('customer', 'p-subs-cust@example.com');
      await request(app.getHttpServer())
        .post('/api/v1/admin/subscriptions/grant')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ user_id: customer.userId, plan_id: PLAN_PLATINUM })
        .expect(201);

      const all = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(all.body.meta.total).toBe(1);
      expect(all.body.data[0]).toMatchObject({
        status: 'active',
        user: { id: customer.userId, role: 'customer' },
        plan: { id: PLAN_PLATINUM, code: 'platinum' },
      });
      expect(all.body.data[0].currentPeriodEnd).toBeTypeOf('string');

      // A non-matching status filter returns an empty page.
      const pendingOnly = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .query({ status: 'pending' })
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(pendingOnly.body.data).toEqual([]);
    });

    it('persists overdue actives as expired on read (WP-7 D6) and lists the expired status', async () => {
      const admin = await loginAdmin('super_admin', 'p-subs-exp@example.com');
      const customer = await register('customer', 'p-subs-exp-c@example.com');
      const grant = await request(app.getHttpServer())
        .post('/api/v1/admin/subscriptions/grant')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ user_id: customer.userId, plan_id: PLAN_PLATINUM })
        .expect(201);
      const row = prisma.subscriptions.find((s) => s.id === (grant.body.data.id as string))!;
      row.currentPeriodEnd = new Date(Date.now() - 1000);

      const list = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(list.body.data[0].status).toBe('expired');
      expect(
        prisma.subscriptions.find((s) => s.id === row.id)?.status,
      ).toBe('expired');

      const expired = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .query({ status: 'expired' })
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(expired.body.data).toHaveLength(1);
    });

    it('view roles: ops/support/finance 200; content_admin 403; customer 401', async () => {
      const admin = await loginAdmin('super_admin', 'p-subs-roles-super@example.com');
      const customer = await register('customer', 'p-subs-roles-c@example.com');      await request(app.getHttpServer())
        .post('/api/v1/admin/subscriptions/grant')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ user_id: customer.userId, plan_id: PLAN_PLATINUM })
        .expect(201);

      for (const role of ['operations_admin', 'support_admin', 'finance_admin']) {
        const session = await loginAdmin(role, `p-subs-roles-${role}@example.com`);
        await request(app.getHttpServer())
          .get('/api/v1/admin/subscriptions')
          .set('Authorization', `Bearer ${session.accessToken}`)
          .expect(200);
      }
      const content = await loginAdmin('content_admin', 'p-subs-roles-content@example.com');
      const denied = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .set('Authorization', `Bearer ${content.accessToken}`);
      expect(denied.status).toBe(403);
      const customerRes = await request(app.getHttpServer()).get('/api/v1/admin/subscriptions');
      expect(customerRes.status).toBe(401);
    });

    it('rejects an invalid status filter with 400', async () => {
      const admin = await loginAdmin('super_admin', 'p-subs-badstatus@example.com');
      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/subscriptions')
        .query({ status: 'weird' })
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(res.status).toBe(400);
    });
  });
});

function uid(): string {
  return '00000000-0000-4000-8000-' + String(Math.floor(Math.random() * 1e12)).padStart(12, '0');
}
