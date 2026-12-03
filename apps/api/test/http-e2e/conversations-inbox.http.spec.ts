/**
 * Real-HTTP E2E — unified inbox listing on the REAL database.
 *
 * Regression net for the perf-remediation inbox batching: the list is
 * assembled from batched reads (participants, thread contexts, unread
 * counts, last messages, peer identities) instead of a per-conversation
 * fan-out, with byte-identical response semantics — real peer identity
 * rules (technician displayName on service-request threads, merchant
 * businessName on product threads, generic labels where the rule says
 * so), unread counts, last message + timestamp, context titles, and
 * pagination meta.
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
const adminEmail = 'admin-inbox@example.com';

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

async function onboardMerchant(email: string): Promise<{ session: Session; businessName: string }> {
  const session = await register('merchant', email);
  await request(ctx.app.getHttpServer())
    .patch(`${base}/merchant/profile`)
    .set(auth(session.accessToken))
    .send({ businessName: `متجر ${email}` })
    .expect(200);
  return { session, businessName: `متجر ${email}` };
}

beforeAll(async () => {
  ctx = await createHttpTestApp();
  await resetDatabase(ctx.prisma);
  baseline = await seedBaseline(ctx.prisma);
  await seedAdmin(ctx.prisma, adminEmail);
}, 60_000);

afterAll(async () => {
  await ctx.close();
});

describe('GET /conversations — batched inbox assembly (real DB)', () => {
  it('resolves service-request and product threads with the documented identity rules', async () => {
    // --- Actors -------------------------------------------------------------
    const customer = await register('customer', 'inbox-customer@example.com');
    const merchant = await onboardMerchant('inbox-merchant@example.com');
    const technician = await register('technician', 'inbox-technician@example.com');
    await request(ctx.app.getHttpServer())
      .patch(`${base}/technician/profile`)
      .set(auth(technician.accessToken))
      .send({ display_name: 'فني الصيانة' })
      .expect(200);
    await request(ctx.app.getHttpServer())
      .post(`${base}/technician/services`)
      .set(auth(technician.accessToken))
      .send({ service_id: baseline.serviceId })
      .expect(201);
    const techProfile = await ctx.prisma.technicianProfile.findFirstOrThrow({
      where: { userId: technician.userId },
      select: { id: true },
    });
    const admin = await loginAdminMfa(ctx.prisma, ctx.app.getHttpServer(), adminEmail);
    await request(ctx.app.getHttpServer())
      .post(`${base}/admin/technicians/${techProfile.id}/verification`)
      .set(auth(admin.accessToken))
      .send({ status: 'verified' })
      .expect(200);

    // --- Customer location + service request --------------------------------
    const location = await request(ctx.app.getHttpServer())
      .post(`${base}/locations`)
      .set(auth(customer.accessToken))
      .send({ label: 'المنزل', address_text: 'شارع التحرير 1', city: 'القاهرة' })
      .expect(201);
    const created = await request(ctx.app.getHttpServer())
      .post(`${base}/service-requests`)
      .set(auth(customer.accessToken))
      .send({
        technician_id: techProfile.id,
        appliance_category_id: baseline.categoryId,
        service_id: baseline.serviceId,
        problem_description: 'الغسالة لا تدور إطلاقا',
        location_id: location.body.data.id,
      })
      .expect(201);
    const requestId = created.body.data.id as string;

    // --- Product ------------------------------------------------------------
    const product = await request(ctx.app.getHttpServer())
      .post(`${base}/merchant/products`)
      .set(auth(merchant.session.accessToken))
      .send({ nameAr: 'فلتر غسالة', price: 75, stockQuantity: 4 })
      .expect(201);
    const productId = product.body.data.id as string;

    // --- Open both threads + exchange messages ------------------------------
    const requestThread = await request(ctx.app.getHttpServer())
      .get(`${base}/service-requests/${requestId}/conversation`)
      .set(auth(customer.accessToken))
      .expect(200);
    const requestConversationId = requestThread.body.data.id as string;
    await request(ctx.app.getHttpServer())
      .post(`${base}/conversations/${requestConversationId}/messages`)
      .set(auth(technician.accessToken))
      .send({ body: 'سأمرض بكرة الساعة العاشرة' })
      .expect(201);

    const productThread = await request(ctx.app.getHttpServer())
      .get(`${base}/products/${productId}/conversation`)
      .set(auth(customer.accessToken))
      .expect(200);
    const productConversationId = productThread.body.data.id as string;
    await request(ctx.app.getHttpServer())
      .post(`${base}/conversations/${productConversationId}/messages`)
      .set(auth(customer.accessToken))
      .send({ body: 'هل الفلتر متوفر؟' })
      .expect(201);

    // --- Customer inbox ------------------------------------------------------
    const customerInbox = await request(ctx.app.getHttpServer())
      .get(`${base}/conversations`)
      .set(auth(customer.accessToken))
      .query({ page: 1, limit: 20 })
      .expect(200);
    expect(customerInbox.body.data).toHaveLength(2);
    expect(customerInbox.body.meta).toMatchObject({ page: 1, limit: 20, total: 2, totalPages: 1 });

    const byThreadId = new Map(
      (customerInbox.body.data as Array<Record<string, unknown>>).map((item) => [
        item.serviceRequestId ?? item.productId,
        item,
      ]),
    );
    const serviceThreadItem = byThreadId.get(requestId) as Record<string, unknown>;
    // Real peer identity: the verified technician's displayName.
    expect(serviceThreadItem['peerNameAr']).toBe('فني الصيانة');
    expect(serviceThreadItem['contextTitleAr']).toBe('الغسالة لا تدور إطلاقا');
    expect(serviceThreadItem['lastMessageAr']).toBe('سأمرض بكرة الساعة العاشرة');
    expect(serviceThreadItem['lastMessageAt']).toBeTypeOf('string');
    // The technician's message is unread by the customer.
    expect(serviceThreadItem['unreadCount']).toBe(1);
    expect(serviceThreadItem['serviceRequestId']).toBe(requestId);

    const productThreadItem = byThreadId.get(productId) as Record<string, unknown>;
    // Merchant identity on product threads viewed by the initiator.
    expect(productThreadItem['peerNameAr']).toBe(merchant.businessName);
    expect(productThreadItem['contextTitleAr']).toBe('فلتر غسالة');
    expect(productThreadItem['lastMessageAr']).toBe('هل الفلتر متوفر؟');
    expect(productThreadItem['unreadCount']).toBe(0);
    expect(productThreadItem['productId']).toBe(productId);

    // --- Technician inbox ----------------------------------------------------
    const technicianInbox = await request(ctx.app.getHttpServer())
      .get(`${base}/conversations`)
      .set(auth(technician.accessToken))
      .query({ page: 1, limit: 20 })
      .expect(200);
    expect(technicianInbox.body.data).toHaveLength(1);
    const technicianItem = technicianInbox.body.data[0] as Record<string, unknown>;
    // No customer name exists: generic label, customer avatar (unset → null).
    expect(technicianItem['peerNameAr']).toBe('عميل');
    expect(technicianItem['peerAvatarUrl']).toBeNull();
    expect(technicianItem['contextTitleAr']).toBe('الغسالة لا تدور إطلاقا');
    expect(technicianItem['unreadCount']).toBe(0);
    expect(technicianItem['lastMessageAr']).toBe('سأمرض بكرة الساعة العاشرة');

    // --- Merchant inbox ------------------------------------------------------
    const merchantInbox = await request(ctx.app.getHttpServer())
      .get(`${base}/conversations`)
      .set(auth(merchant.session.accessToken))
      .query({ page: 1, limit: 20 })
      .expect(200);
    expect(merchantInbox.body.data).toHaveLength(1);
    const merchantItem = merchantInbox.body.data[0] as Record<string, unknown>;
    // The initiator is a customer: generic label + customer avatar (unset → null).
    expect(merchantItem['peerNameAr']).toBe('عميل');
    expect(merchantItem['peerAvatarUrl']).toBeNull();
    expect(merchantItem['contextTitleAr']).toBe('فلتر غسالة');
    expect(merchantItem['lastMessageAr']).toBe('هل الفلتر متوفر؟');
    // The customer's message is unread by the merchant.
    expect(merchantItem['unreadCount']).toBe(1);
  });

  it('marks peer messages read when the thread is opened (truthy unread counts)', async () => {
    const customer = await register('customer', 'inbox-read@example.com');
    const merchant = await onboardMerchant('inbox-read-merchant@example.com');
    const product = await request(ctx.app.getHttpServer())
      .post(`${base}/merchant/products`)
      .set(auth(merchant.session.accessToken))
      .send({ nameAr: 'خرطوم صرف', price: 40 })
      .expect(201);

    const thread = await request(ctx.app.getHttpServer())
      .get(`${base}/products/${product.body.data.id}/conversation`)
      .set(auth(customer.accessToken))
      .expect(200);
    const conversationId = thread.body.data.id as string;
    await request(ctx.app.getHttpServer())
      .post(`${base}/conversations/${conversationId}/messages`)
      .set(auth(customer.accessToken))
      .send({ body: 'السعر نهائي؟' })
      .expect(201);

    // Merchant has 1 unread before opening the thread.
    const before = await request(ctx.app.getHttpServer())
      .get(`${base}/conversations`)
      .set(auth(merchant.session.accessToken))
      .query({ page: 1, limit: 20 })
      .expect(200);
    expect((before.body.data[0] as Record<string, unknown>)['unreadCount']).toBe(1);

    // Opening the thread marks the peer's messages read for truthful counts.
    await request(ctx.app.getHttpServer())
      .get(`${base}/conversations/${conversationId}/messages`)
      .set(auth(merchant.session.accessToken))
      .query({ page: 1, limit: 20 })
      .expect(200);
    const after = await request(ctx.app.getHttpServer())
      .get(`${base}/conversations`)
      .set(auth(merchant.session.accessToken))
      .query({ page: 1, limit: 20 })
      .expect(200);
    expect((after.body.data[0] as Record<string, unknown>)['unreadCount']).toBe(0);
  });
});
