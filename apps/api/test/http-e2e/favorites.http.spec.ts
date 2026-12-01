/**
 * Real-HTTP E2E — Favorites (docs/07_API.md §13).
 *
 * HTTP → NestJS (guards, pipes, controllers) → services → Prisma →
 * PostgreSQL (`khabir_test`) → HTTP response. Nothing is mocked.
 *
 * Covers: add (technician XOR merchant), list with target summaries,
 * remove (owner-only), duplicate behavior (409), favoritable validation
 * (unverified technician → 404), and authorization (unauthenticated 401,
 * non-customer role 401, no existence leak on foreign deletes).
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
const adminEmail = 'admin-favorites@example.com';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function register(role: 'customer' | 'technician' | 'merchant', email: string): Promise<Session> {
  const res = await request(ctx.app.getHttpServer())
    .post(`${base}/auth/register`)
    .send({ role, email, password: PASSWORD })
    .expect(201);
  return {
    accessToken: res.body.data.accessToken,
    refreshToken: res.body.data.refreshToken,
    userId: res.body.data.user.id,
  };
}

/** Registers a technician, fills the profile, and verifies it via admin. */
async function setupVerifiedTechnician(email: string): Promise<{ session: Session; profileId: string }> {
  const session = await register('technician', email);
  await request(ctx.app.getHttpServer())
    .patch(`${base}/technician/profile`)
    .set(auth(session.accessToken))
    .send({ display_name: 'فني المفضلة' })
    .expect(200);
  await request(ctx.app.getHttpServer())
    .post(`${base}/technician/services`)
    .set(auth(session.accessToken))
    .send({ service_id: baseline.serviceId })
    .expect(201);
  const profile = await ctx.prisma.technicianProfile.findFirstOrThrow({
    where: { userId: session.userId },
    select: { id: true },
  });
  const admin = await loginAdminMfa(ctx.prisma, ctx.app.getHttpServer(), adminEmail);
  await request(ctx.app.getHttpServer())
    .post(`${base}/admin/technicians/${profile.id}/verification`)
    .set(auth(admin.accessToken))
    .send({ status: 'verified' })
    .expect(200);
  return { session, profileId: profile.id };
}

/** Registers a technician that stays UNVERIFIED (not favoritable). */
async function setupPendingTechnician(email: string): Promise<string> {
  const session = await register('technician', email);
  await request(ctx.app.getHttpServer())
    .patch(`${base}/technician/profile`)
    .set(auth(session.accessToken))
    .send({ display_name: 'فني بانتظار التوثيق' })
    .expect(200);
  const profile = await ctx.prisma.technicianProfile.findFirstOrThrow({
    where: { userId: session.userId },
    select: { id: true },
  });
  return profile.id;
}

beforeAll(async () => {
  ctx = await createHttpTestApp();
  await resetDatabase(ctx.prisma);
  baseline = await seedBaseline(ctx.prisma);
  await seedAdmin(ctx.prisma, adminEmail);
});

afterAll(async () => {
  await ctx.close();
});

describe('HTTP E2E — favorites (docs/07 §13)', () => {
  it('add → list → duplicate → remove lifecycle for a technician target', async () => {
    const customer = await register('customer', 'fav-c@example.com');
    const { profileId } = await setupVerifiedTechnician('fav-t@example.com');

    // Add: exactly one target kind; 201 with the resolved summary.
    const added = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({ technician_id: profileId })
      .expect(201);
    const favoriteId = added.body.data.id as string;
    expect(added.body.data.kind).toBe('technician');
    expect(added.body.data.technician.id).toBe(profileId);
    expect(added.body.data.technician.displayName).toBe('فني المفضلة');
    expect(added.body.data.technician.servicesAr).toContain('صيانة غسالات');
    expect(added.body.data.merchant).toBeNull();

    // Duplicate add is a CONFLICT per the codebase's duplicate contract.
    const duplicate = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({ technician_id: profileId });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    // List: the owner sees the favorite with the target summary.
    const list = await request(ctx.app.getHttpServer())
      .get(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(list.body.data.map((f: { id: string }) => f.id)).toContain(favoriteId);
    expect(list.body.data[0].technician.id).toBe(profileId);
    expect(list.body.meta.total).toBe(1);

    // Validation: both targets (or neither) is a 400.
    const both = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({ technician_id: profileId, merchant_id: '00000000-0000-4000-8000-000000000000' });
    expect(both.status).toBe(400);
    const neither = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({});
    expect(neither.status).toBe(400);

    // Remove by the owner: 204, then it is gone from the list.
    await request(ctx.app.getHttpServer())
      .delete(`${base}/favorites/${favoriteId}`)
      .set(auth(customer.accessToken))
      .expect(204);
    const afterRemove = await request(ctx.app.getHttpServer())
      .get(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(afterRemove.body.data.map((f: { id: string }) => f.id)).not.toContain(favoriteId);

    // Remove again: 404 (already gone).
    const again = await request(ctx.app.getHttpServer())
      .delete(`${base}/favorites/${favoriteId}`)
      .set(auth(customer.accessToken));
    expect(again.status).toBe(404);

    // Audit trail records both lifecycle events.
    const audits = await ctx.prisma.auditLog.findMany({
      where: { entityType: 'favorite', entityId: favoriteId },
      select: { action: true },
    });
    expect(audits.map((a) => a.action).sort()).toEqual(['favorites.add', 'favorites.remove']);
  });

  it('merchant target: add, list summary, remove', async () => {
    const customer = await register('customer', 'fav-merchant-c@example.com');
    const merchant = await register('merchant', 'fav-m@example.com');
    await request(ctx.app.getHttpServer())
      .patch(`${base}/merchant/profile`)
      .set(auth(merchant.accessToken))
      .send({ businessName: 'متجر المفضلة' })
      .expect(200);
    const merchantProfile = await ctx.prisma.merchantProfile.findFirstOrThrow({
      where: { userId: merchant.userId },
      select: { id: true },
    });

    const added = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({ merchant_id: merchantProfile.id })
      .expect(201);
    const favoriteId = added.body.data.id as string;
    expect(added.body.data.kind).toBe('merchant');
    expect(added.body.data.merchant.businessName).toBe('متجر المفضلة');
    expect(added.body.data.technician).toBeNull();

    const list = await request(ctx.app.getHttpServer())
      .get(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].merchant.businessName).toBe('متجر المفضلة');

    await request(ctx.app.getHttpServer())
      .delete(`${base}/favorites/${favoriteId}`)
      .set(auth(customer.accessToken))
      .expect(204);
  });

  it('favoritable validation: unverified technician and unknown ids are 404', async () => {
    const customer = await register('customer', 'fav-validation-c@example.com');
    const pendingProfileId = await setupPendingTechnician('fav-pending-t@example.com');

    const pending = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({ technician_id: pendingProfileId });
    expect(pending.status).toBe(404);
    expect(pending.body.error.code).toBe('NOT_FOUND');

    const unknown = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(customer.accessToken))
      .send({ merchant_id: '00000000-0000-4000-8000-000000000000' });
    expect(unknown.status).toBe(404);
  });

  it('authorization: unauthenticated 401, technician role 401, ownership on delete', async () => {
    const owner = await register('customer', 'fav-owner@example.com');
    const other = await register('customer', 'fav-other@example.com');
    const { session: tech, profileId } = await setupVerifiedTechnician('fav-auth-t@example.com');

    const added = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(owner.accessToken))
      .send({ technician_id: profileId })
      .expect(201);
    const favoriteId = added.body.data.id as string;

    // Unauthenticated: 401 on every route.
    await request(ctx.app.getHttpServer()).get(`${base}/favorites`).expect(401);
    await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .send({ technician_id: profileId })
      .expect(401);
    await request(ctx.app.getHttpServer())
      .delete(`${base}/favorites/${favoriteId}`)
      .expect(401);

    // A technician token is NOT a customer token: 401 (role not leaked).
    await request(ctx.app.getHttpServer())
      .get(`${base}/favorites`)
      .set(auth(tech.accessToken))
      .expect(401);
    const techAdd = await request(ctx.app.getHttpServer())
      .post(`${base}/favorites`)
      .set(auth(tech.accessToken))
      .send({ technician_id: profileId });
    expect(techAdd.status).toBe(401);

    // Ownership: another customer's delete is the same 404 (no leak) and
    // the owner's row survives it.
    const foreign = await request(ctx.app.getHttpServer())
      .delete(`${base}/favorites/${favoriteId}`)
      .set(auth(other.accessToken));
    expect(foreign.status).toBe(404);
    const ownerList = await request(ctx.app.getHttpServer())
      .get(`${base}/favorites`)
      .set(auth(owner.accessToken))
      .expect(200);
    expect(ownerList.body.data.map((f: { id: string }) => f.id)).toContain(favoriteId);

    // Favorites are private per user: the other customer's list is empty.
    const otherList = await request(ctx.app.getHttpServer())
      .get(`${base}/favorites`)
      .set(auth(other.accessToken))
      .expect(200);
    expect(otherList.body.data).toHaveLength(0);
  });
});
