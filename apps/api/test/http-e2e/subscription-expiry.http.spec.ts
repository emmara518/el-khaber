/**
 * Real-HTTP E2E — subscription lifecycle read (WP-7 D6 write-through).
 *
 * Regression net for the perf-remediation read path: the lifecycle is
 * evaluated on the read itself, an overdue ACTIVE subscription is
 * persisted as `expired` AND presented as `expired` — never as active —
 * and the effective entitlements of the expired plan stop resolving.
 */

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  PASSWORD,
  base,
  createHttpTestApp,
  resetDatabase,
  loginAdminMfa,
  seedAdmin,
  seedBaseline,
  type BaselineIds,
  type HttpTestContext,
  type Session,
} from './harness';

let ctx: HttpTestContext;
let baseline: BaselineIds;
const adminEmail = 'admin-sub-expiry@example.com';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  ctx = await createHttpTestApp();
  await resetDatabase(ctx.prisma);
  baseline = await seedBaseline(ctx.prisma);
  await seedAdmin(ctx.prisma, adminEmail);
}, 60_000);

afterAll(async () => {
  await ctx.close();
});

describe('GET /subscriptions/current — overdue active subscription expires on read', () => {
  it('presents AND persists the expired status; entitlements stop resolving', async () => {
    const customer = await register('customer', 'sub-expiry@example.com');
    const admin = await loginAdminMfa(ctx.prisma, ctx.app.getHttpServer(), adminEmail);

    const submission = await request(ctx.app.getHttpServer())
      .post(`${base}/subscriptions`)
      .set(auth(customer.accessToken))
      .send({ plan_id: baseline.planId, method: 'instapay', transfer_reference: 'TRX-EXP-1' })
      .expect(201);
    const approved = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/payments/submissions/${submission.body.data.id}/approve`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(approved.body.data.status).toBe('approved');

    // Before the period elapses the subscription is active with its plan
    // entitlements.
    const active = await request(ctx.app.getHttpServer())
      .get(`${base}/me/subscription`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(active.body.data.subscription.status).toBe('active');
    expect(active.body.data.entitlements).toEqual(['priority_support']);

    // Force the period end into the past (the documented lazy-expiry case:
    // no scheduler exists; the read itself evaluates the lifecycle).
    await ctx.prisma.subscription.updateMany({
      where: { userId: customer.userId, status: 'active' },
      data: { currentPeriodEnd: new Date(Date.now() - 60_000) },
    });

    const current = await request(ctx.app.getHttpServer())
      .get(`${base}/subscriptions/current`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(current.body.data.status).toBe('expired');
    expect(current.body.data.plan.code).toBe('customer-platinum');

    const meSubscription = await request(ctx.app.getHttpServer())
      .get(`${base}/me/subscription`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(meSubscription.body.data.subscription.status).toBe('expired');
    // The expired plan no longer contributes effective entitlements.
    expect(meSubscription.body.data.entitlements).toEqual([]);

    // The read is a WRITE-THROUGH: the persisted row is expired too, so
    // every later consumer sees the truthful lifecycle state.
    const persisted = await ctx.prisma.subscription.findFirstOrThrow({
      where: { userId: customer.userId },
      select: { status: true },
    });
    expect(persisted.status).toBe('expired');
  });
});

async function register(role: 'customer', email: string): Promise<Session> {
  const res = await request(ctx.app.getHttpServer())
    .post(`${base}/auth/register`)
    .send({ role, email, password: PASSWORD })
    .expect(201);
  return { accessToken: res.body.data.accessToken, userId: res.body.data.user.id };
}
