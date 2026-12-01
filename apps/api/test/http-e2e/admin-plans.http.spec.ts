/**
 * Real-HTTP E2E — ADMIN plan management (docs/08_SUBSCRIPTIONS.md §17,
 * docs/09_ADMIN.md §12). Verifies over real HTTP against the isolated
 * PostgreSQL test database: full plan catalogue, plan updates with
 * before/after audit, entitlement attach/detach (plan_entitlements
 * persistence + effective-entitlement resolution), the
 * active-subscriptions view with WP-7 D6 persisted expiry, and the
 * enforced role matrix.
 */

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { hashPassword } from '../../dist/auth/password';

import {
  PASSWORD,
  base,
  createHttpTestApp,
  resetDatabase,
  loginAdminMfa,
  seedAdmin,
  seedBaseline,
  testAdminMfaData,
  type BaselineIds,
  type HttpTestContext,
  type Session,
} from './harness';

let ctx: HttpTestContext;
let baseline: BaselineIds;
const adminEmail = 'admin-plans-http@example.com';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Seeds an admin of ANY role (harness seedAdmin is super-only). */
async function seedRoleAdmin(email: string, role: string): Promise<void> {
  await ctx.prisma.adminUser.create({
    data: {
      email,
      passwordHash: await hashPassword(PASSWORD),
      role: role as never,
      status: 'active',
      ...testAdminMfaData(),
    },
  });
}

async function register(role: 'customer' | 'technician' | 'merchant', email: string): Promise<Session> {
  const res = await request(ctx.app.getHttpServer())
    .post(`${base}/auth/register`)
    .send({ role, email, password: PASSWORD })
    .expect(201);
  return { accessToken: res.body.data.accessToken, userId: res.body.data.user.id };
}

async function loginAdmin(email: string): Promise<string> {
  return (await loginAdminMfa(ctx.prisma, ctx.app.getHttpServer(), email)).accessToken;
}

beforeAll(async () => {
  ctx = await createHttpTestApp();
  await resetDatabase(ctx.prisma);
  baseline = await seedBaseline(ctx.prisma);
  await seedAdmin(ctx.prisma, adminEmail);
  await seedRoleAdmin('finance-plans-http@example.com', 'finance_admin');
  await seedRoleAdmin('ops-plans-http@example.com', 'operations_admin');
  await seedRoleAdmin('content-plans-http@example.com', 'content_admin');
});

afterAll(async () => {
  await ctx.close();
});

describe('HTTP E2E — admin plan management', () => {
  it('lists the FULL catalogue (inactive plans included) for super + finance', async () => {
    const superToken = await loginAdmin(adminEmail);
    const res = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/plans/manage`)
      .set(auth(superToken))
      .expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    const platinum = res.body.data.find((p: { id: string }) => p.id === baseline.planId);
    expect(platinum).toBeDefined();
    expect(platinum.isActive).toBe(true);
    expect(platinum.price).toBe(99);

    const financeToken = await loginAdmin('finance-plans-http@example.com');
    await request(ctx.app.getHttpServer())
      .get(`${base}/admin/plans/manage`)
      .set(auth(financeToken))
      .expect(200);
  });

  it('updates a plan (price/name/activation) and writes a before/after audit row', async () => {
    const superToken = await loginAdmin(adminEmail);
    // A dedicated INACTIVE plan for update assertions.
    const plan = await ctx.prisma.subscriptionPlan.create({
      data: {
        role: 'customer',
        code: 'http-plans-basic',
        nameAr: 'خطة أساسية',
        nameEn: 'Basic',
        billingInterval: 'monthly',
        price: 0,
        currency: 'EGP',
        isActive: false,
        sortOrder: 9,
      },
    });
    const res = await request(ctx.app.getHttpServer())
      .patch(`${base}/admin/plans/${plan.id}`)
      .set(auth(superToken))
      .send({ name_ar: 'خطة أساسية (معدلة)', price: 149.99, sort_order: 4 })
      .expect(200);
    expect(res.body.data).toMatchObject({ nameAr: 'خطة أساسية (معدلة)', price: 149.99, sortOrder: 4 });

    const audit = await ctx.prisma.auditLog.findFirst({
      where: { action: 'admin.plan.updated', entityId: plan.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).not.toBeNull();
    expect(audit?.beforeJson).toMatchObject({ price: 0 });
    expect(audit?.afterJson).toMatchObject({ price: 149.99 });

    // Activation is visible on the customer plan list.
    const customer = await register('customer', 'plans-http-cust@example.com');
    await request(ctx.app.getHttpServer())
      .patch(`${base}/admin/plans/${plan.id}`)
      .set(auth(superToken))
      .send({ is_active: true })
      .expect(200);
    const plans = await request(ctx.app.getHttpServer())
      .get(`${base}/subscription-plans`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(plans.body.data.map((p: { id: string }) => p.id)).toContain(plan.id);

    // Validation failure: negative price → 400, nothing persisted.
    await request(ctx.app.getHttpServer())
      .patch(`${base}/admin/plans/${plan.id}`)
      .set(auth(superToken))
      .send({ price: -5 })
      .expect(400);
  });

  it('attach + detach plan entitlements persist and feed effective entitlements', async () => {
    const superToken = await loginAdmin(adminEmail);
    // The shared harness seedBaseline() ALREADY attaches priority_support to
    // the baseline plan. Detach it first so this test starts from a clean
    // slate and exercises the real attach → duplicate → detach lifecycle.
    await request(ctx.app.getHttpServer())
      .delete(`${base}/admin/plans/${baseline.planId}/entitlements/${baseline.entitlementId}`)
      .set(auth(superToken))
      .expect(200);

    const attached = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/plans/${baseline.planId}/entitlements`)
      .set(auth(superToken))
      .send({ entitlement_id: baseline.entitlementId, limit_value: 5 })
      .expect(201);
    expect(attached.body.data).toMatchObject({
      planId: baseline.planId,
      code: 'priority_support',
      limitValue: 5,
    });

    const link = await ctx.prisma.planEntitlement.findUnique({
      where: {
        planId_entitlementId: { planId: baseline.planId, entitlementId: baseline.entitlementId },
      },
    });
    expect(link?.limitValue).toBe(5);

    // Effective entitlements resolve through the plan attachment.
    const customer = await register('customer', 'plans-http-ent@example.com');
    await request(ctx.app.getHttpServer())
      .post(`${base}/admin/subscriptions/grant`)
      .set(auth(superToken))
      .send({ user_id: customer.userId, plan_id: baseline.planId })
      .expect(201);
    const me = await request(ctx.app.getHttpServer())
      .get(`${base}/me/entitlements`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(me.body.data.entitlements).toContain('priority_support');

    // Duplicate attach → 409; detach → 200 + audit; effective entitlement gone.
    await request(ctx.app.getHttpServer())
      .post(`${base}/admin/plans/${baseline.planId}/entitlements`)
      .set(auth(superToken))
      .send({ entitlement_id: baseline.entitlementId })
      .expect(409);

    const detached = await request(ctx.app.getHttpServer())
      .delete(`${base}/admin/plans/${baseline.planId}/entitlements/${baseline.entitlementId}`)
      .set(auth(superToken))
      .expect(200);
    expect(detached.body.data).toMatchObject({ planId: baseline.planId, code: 'priority_support' });
    expect(
      await ctx.prisma.planEntitlement.findUnique({
        where: {
          planId_entitlementId: { planId: baseline.planId, entitlementId: baseline.entitlementId },
        },
      }),
    ).toBeNull();
    const auditDetach = await ctx.prisma.auditLog.findFirst({
      where: { action: 'admin.plan.entitlement.detached' },
      orderBy: { createdAt: 'desc' },
    });
    expect(auditDetach?.beforeJson).toMatchObject({ limitValue: 5 });

    const meAfter = await request(ctx.app.getHttpServer())
      .get(`${base}/me/entitlements`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(meAfter.body.data.entitlements).not.toContain('priority_support');
  });

  it('active-subscriptions view: paginated envelope, status filter, D6 persisted expiry', async () => {
    const superToken = await loginAdmin(adminEmail);
    const active = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/subscriptions`)
      .set(auth(superToken))
      .query({ status: 'active', page: 1, limit: 10 })
      .expect(200);
    expect(active.body.meta).toMatchObject({ page: 1, limit: 10 });
    const activeRow = active.body.data.find(
      (s: { user: { email: string } }) => s.user.email === 'plans-http-ent@example.com',
    );
    expect(activeRow).toBeDefined();
    expect(activeRow.status).toBe('active');

    const all = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/subscriptions`)
      .set(auth(superToken))
      .expect(200);
    const row = all.body.data.find(
      (s: { user: { email: string } }) => s.user.email === 'plans-http-ent@example.com',
    );
    expect(row).toBeDefined();
    expect(row.plan.code).toBe('customer-platinum');
    expect(row.currentPeriodEnd).toBeTypeOf('string');

    // Force the period into the past; the view PERSISTS expiry (WP-7 D6).
    await ctx.prisma.subscription.update({
      where: { id: row.id },
      data: { currentPeriodEnd: new Date(Date.now() - 1000) },
    });
    const after = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/subscriptions`)
      .set(auth(superToken))
      .query({ status: 'expired' })
      .expect(200);
    const expiredRow = after.body.data.find((s: { id: string }) => s.id === row.id);
    expect(expiredRow).toBeDefined();
    const persisted = await ctx.prisma.subscription.findUnique({ where: { id: row.id } });
    expect(persisted?.status).toBe('expired');
  });

  it('role matrix: finance may PATCH; ops may VIEW subscriptions; content is 403', async () => {
    const financeToken = await loginAdmin('finance-plans-http@example.com');
    await request(ctx.app.getHttpServer())
      .patch(`${base}/admin/plans/${baseline.planId}`)
      .set(auth(financeToken))
      .send({ sort_order: 2 })
      .expect(200);

    const opsToken = await loginAdmin('ops-plans-http@example.com');
    await request(ctx.app.getHttpServer())
      .get(`${base}/admin/subscriptions`)
      .set(auth(opsToken))
      .expect(200);
    const opsPatch = await request(ctx.app.getHttpServer())
      .patch(`${base}/admin/plans/${baseline.planId}`)
      .set(auth(opsToken))
      .send({ price: 1 });
    expect(opsPatch.status).toBe(403);

    const contentToken = await loginAdmin('content-plans-http@example.com');
    const contentSubs = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/subscriptions`)
      .set(auth(contentToken));
    expect(contentSubs.status).toBe(403);
    const contentCatalog = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/plans/manage`)
      .set(auth(contentToken));
    expect(contentCatalog.status).toBe(403);

    const customer = await register('customer', 'plans-http-role@example.com');
    const anon = await request(ctx.app.getHttpServer())
      .patch(`${base}/admin/plans/${baseline.planId}`)
      .set(auth(customer.accessToken))
      .send({ price: 5 });
    expect(anon.status).toBe(401);
  });
});

