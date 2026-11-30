/**
 * Gate 4 — real-HTTP critical customer journey under PRODUCTION signup
 * semantics.
 *
 * HTTP -> NestJS guards/controllers -> services -> Prisma -> PostgreSQL
 * (`khabir_test`). The only test doubles are:
 *   - the email delivery boundary (in-memory capture of the one-time token),
 *   - the disposable local test database itself.
 *
 * The app boots with NODE_ENV=production so registration creates a `pending`
 * account and email verification is a real dependency, exactly as in the
 * deployed release. Nothing else is mocked.
 *
 * Journey covered:
 *   register (pending) -> pre-verification session/login denied -> verify
 *   email -> login -> customer profile + owned location -> technician
 *   onboarding + admin verification + discovery -> service-request creation
 *   -> ownership boundaries -> accept -> on_the_way -> in_progress ->
 *   complete -> customer view -> technician view -> admin visibility/audit.
 *
 * The harness fails closed on the dedicated local `khabir_test` database and
 * cleans every probe row it creates.
 */

import { createRequire } from 'node:module';

import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { assertTestDatabaseIdentity, resolveTestDatabaseUrl } from './env';

import type { INestApplication } from '@nestjs/common';

const requireCjs = createRequire(import.meta.url);
const TEST_DB = resolveTestDatabaseUrl();

const base = '/api/v1';
const PASSWORD = 'sup3rsecretP4ss';
const RUN = `${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
const PREFIX = `gate4-journey-${RUN}`;
const CUSTOMER_EMAIL = `${PREFIX}-customer@example.com`;
const TECHNICIAN_EMAIL = `${PREFIX}-technician@example.com`;
const OTHER_CUSTOMER_EMAIL = `${PREFIX}-other-customer@example.com`;
const OTHER_TECHNICIAN_EMAIL = `${PREFIX}-other-technician@example.com`;
const PENDING_TECHNICIAN_EMAIL = `${PREFIX}-pending-technician@example.com`;
const ADMIN_EMAIL = `${PREFIX}-admin@example.com`;
const ADMIN_MFA_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

let app: INestApplication;
let prisma: PrismaClient;
let deliveredToken: string | undefined;

const savedEnv = new Map<string, string | undefined>();

function setEnv(name: string, value: string): void {
  if (!savedEnv.has(name)) {
    savedEnv.set(name, process.env[name]);
  }
  process.env[name] = value;
}

function api() {
  return request(app.getHttpServer());
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

interface JourneySession {
  accessToken: string;
  userId: string;
}

interface BaselineIds {
  categoryId: string;
  serviceId: string;
}

let baseline: BaselineIds;

let customer: JourneySession;
let technician: JourneySession & { profileId: string };
let otherCustomer: JourneySession;
let otherTechnician: JourneySession & { profileId: string };
let adminToken: string;
let locationId: string;

async function cleanupProbeRows(): Promise<void> {
  await prisma.serviceRequest.deleteMany({
    where: {
      OR: [
        { customer: { email: { startsWith: PREFIX } } },
        { technician: { user: { email: { startsWith: PREFIX } } } },
      ],
    },
  });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.adminUser.deleteMany({ where: { email: { startsWith: PREFIX } } });
}

async function loginAdmin(): Promise<string> {
  const { generateTotp } = requireCjs('../../dist/admin/admin-mfa') as {
    generateTotp: (secret: string) => string;
  };
  await prisma.adminUser.updateMany({
    where: { email: ADMIN_EMAIL },
    data: { mfaLastUsedCounter: null },
  });
  const login = await api().post(`${base}/admin/auth/login`).send({
    email: ADMIN_EMAIL,
    password: PASSWORD,
  });
  if (login.status !== 200 || typeof login.body.data?.challengeToken !== 'string') {
    throw new Error(`admin MFA challenge failed (${String(login.status)})`);
  }
  const verify = await api().post(`${base}/admin/auth/mfa/verify`).send({
    challengeToken: login.body.data.challengeToken,
    code: generateTotp(ADMIN_MFA_SECRET),
  });
  if (verify.status !== 200 || typeof verify.body.data?.accessToken !== 'string') {
    throw new Error(`admin MFA verification failed (${String(verify.status)})`);
  }
  return verify.body.data.accessToken as string;
}

/** Registers, verifies the delivered one-time token, then logs in. */
async function registerAndVerify(
  role: 'customer' | 'technician',
  email: string,
): Promise<JourneySession> {
  deliveredToken = undefined;
  const registered = await api()
    .post(`${base}/auth/register`)
    .send({ role, email, password: PASSWORD })
    .expect(201);
  expect(registered.body.data.user.status).toBe('pending');
  expect(registered.body.data.user.emailVerified).toBe(false);
  expect(typeof deliveredToken).toBe('string');

  await api().post(`${base}/auth/verify-email`).send({ token: deliveredToken }).expect(200);

  const login = await api()
    .post(`${base}/auth/login`)
    .send({ email, password: PASSWORD })
    .expect(200);
  expect(login.body.data.user.status).toBe('active');
  expect(login.body.data.user.emailVerified).toBe(true);
  return {
    accessToken: login.body.data.accessToken as string,
    userId: login.body.data.user.id as string,
  };
}

async function seedBaseline(): Promise<BaselineIds> {
  const category = await prisma.applianceCategory.create({
    data: {
      nameAr: 'غسالات اختبار الرحلة',
      slug: `${PREFIX}-washing`,
      isActive: true,
      sortOrder: 1,
    },
  });
  const service = await prisma.service.create({
    data: {
      applianceCategoryId: category.id,
      nameAr: 'صيانة غسالات اختبار الرحلة',
      slug: `${PREFIX}-washing-repair`,
      isActive: true,
      sortOrder: 1,
    },
  });
  await prisma.fault.create({
    data: {
      applianceCategoryId: category.id,
      nameAr: 'لا تدور',
      slug: `${PREFIX}-no-spin`,
      summaryAr: 'الغسالة لا تدور',
      guidanceAr: 'تحقق من مصدر الكهرباء',
      publishStatus: 'published',
    },
  });
  return { categoryId: category.id, serviceId: service.id };
}

async function seedAdmin(): Promise<void> {
  const { hashPassword } = requireCjs('../../dist/auth/password') as {
    hashPassword: (plain: string) => Promise<string>;
  };
  const { encryptMfaSecret } = requireCjs('../../dist/admin/admin-mfa') as {
    encryptMfaSecret: (secret: string) => string;
  };
  await prisma.adminUser.create({
    data: {
      email: ADMIN_EMAIL,
      passwordHash: await hashPassword(PASSWORD),
      role: 'super_admin',
      status: 'active',
      mfaSecretEncrypted: encryptMfaSecret(ADMIN_MFA_SECRET),
      mfaEnabledAt: new Date(),
      mfaLastUsedCounter: null,
    },
  });
}

/**
 * Onboards a technician through the real APIs and verifies them through the
 * admin API. The admin list is used to resolve the profile id — no direct
 * profile lookup bypasses the journey.
 */
async function onboardTechnician(
  email: string,
  options: { withService: boolean; verify?: boolean },
): Promise<JourneySession & { profileId: string }> {
  const session = await registerAndVerify('technician', email);
  await api()
    .patch(`${base}/technician/profile`)
    .set(auth(session.accessToken))
    .send({
      display_name: 'فني رحلة الخبير',
      bio: 'فني اختبار الرحلة',
      experience_years: 6,
      availability_status: 'available',
      areas: [{ label_ar: 'القاهرة' }],
    })
    .expect(200);
  if (options.withService) {
    await api()
      .post(`${base}/technician/services`)
      .set(auth(session.accessToken))
      .send({ service_id: baseline.serviceId })
      .expect(201);
  }

  const listed = await api()
    .get(`${base}/admin/technicians`)
    .set(auth(adminToken))
    .query({ q: email })
    .expect(200);
  const profile = (listed.body.data as Array<{ id: string; user: { email: string } }>).find(
    (item) => item.user.email === email,
  );
  if (profile === undefined) {
    throw new Error(`technician profile not visible to admin for ${email}`);
  }

  if (options.verify !== false) {
    await api()
      .post(`${base}/admin/technicians/${profile.id}/verification`)
      .set(auth(adminToken))
      .send({ status: 'verified' })
      .expect(200);
  }
  return { ...session, profileId: profile.id };
}

beforeAll(async () => {
  setEnv('NODE_ENV', 'production');
  setEnv('DATABASE_URL', TEST_DB.url);
  setEnv('DIRECT_URL', TEST_DB.url);
  setEnv('PORT', '0');
  setEnv('API_GLOBAL_PREFIX', 'api/v1');
  setEnv('CORS_ORIGINS', '');
  setEnv('TRUST_PROXY_HOPS', '0');
  setEnv('JWT_ACCESS_SECRET', 'prod-journey-access-secret-32-characters');
  setEnv('JWT_ACCESS_TTL', '900');
  setEnv('JWT_REFRESH_TTL', '2592000');
  setEnv('JWT_ISSUER', 'khabir-api');
  setEnv('JWT_AUDIENCE', 'khabir');
  setEnv('ADMIN_JWT_ACCESS_SECRET', 'prod-journey-admin-secret-32-characters');
  setEnv('ADMIN_JWT_ISSUER', 'khabir-admin-api');
  setEnv('ADMIN_JWT_AUDIENCE', 'khabir-admin');
  setEnv('RATE_LIMIT_MAX', '100000');
  setEnv('AUTH_RATE_LIMIT_MAX', '100000');
  // Production-only storage configuration is validated at module load. These
  // are inert local test values; no storage call is exercised here.
  setEnv('AVATAR_STORAGE_PROVIDER', 's3');
  setEnv('AVATAR_S3_BUCKET', 'journey-test-bucket');
  setEnv('AVATAR_S3_ACCESS_KEY_ID', 'journey-test-access');
  setEnv('AVATAR_S3_SECRET_ACCESS_KEY', 'journey-test-secret');
  setEnv('AVATAR_PUBLIC_BASE_URL', 'https://cdn.test.invalid/avatars');
  setEnv('PROOF_STORAGE_PROVIDER', 's3');
  setEnv('PROOF_S3_BUCKET', 'journey-test-proofs');
  setEnv('PROOF_S3_ACCESS_KEY_ID', 'journey-test-access');
  setEnv('PROOF_S3_SECRET_ACCESS_KEY', 'journey-test-secret');

  const { AppModule } = requireCjs('../../dist/app.module') as {
    AppModule: new () => unknown;
  };
  const { configureApp } = requireCjs('../../dist/bootstrap/configure-app') as {
    configureApp: (app: INestApplication) => void;
  };
  const { PASSWORD_RESET_DELIVERY } = requireCjs(
    '../../dist/auth/password-reset-delivery.port',
  ) as { PASSWORD_RESET_DELIVERY: symbol };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PASSWORD_RESET_DELIVERY)
    .useValue({
      sendPasswordReset: async () => undefined,
      sendEmailVerification: async (message: { rawToken: string }) => {
        deliveredToken = message.rawToken;
      },
    })
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  prisma = new PrismaClient({ datasources: { db: { url: TEST_DB.url } } });
  await prisma.$connect();
  await assertTestDatabaseIdentity(prisma);

  await cleanupProbeRows();
  baseline = await seedBaseline();
  await seedAdmin();
  adminToken = await loginAdmin();
});

afterAll(async () => {
  if (prisma !== undefined) {
    await cleanupProbeRows();
    await prisma.$disconnect();
  }
  await app?.close();
  for (const [name, value] of savedEnv) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

describe('Gate 4 — production-mode customer journey (real HTTP + real database)', () => {
  it('registration is pending, pre-verification access/login are denied, verification activates the account, and the customer profile is usable', async () => {
    deliveredToken = undefined;
    const registered = await api()
      .post(`${base}/auth/register`)
      .send({ role: 'customer', email: CUSTOMER_EMAIL, password: PASSWORD })
      .expect(201);
    expect(registered.body.data.user.status).toBe('pending');
    expect(registered.body.data.user.emailVerified).toBe(false);
    expect(typeof deliveredToken).toBe('string');

    // The immediate signup session is not a usable account session.
    const signupToken = registered.body.data.accessToken as string;
    const deniedMe = await api().get(`${base}/me`).set(auth(signupToken));
    expect(deniedMe.status).toBe(401);
    expect(deniedMe.body.error.code).toBe('AUTH_REQUIRED');

    // The same pending session cannot write a service request. Guards run
    // before validation, so even an incomplete payload is an auth failure,
    // never a business action.
    const deniedCreate = await api()
      .post(`${base}/service-requests`)
      .set(auth(signupToken))
      .send({ problem_description: 'unverified must not create' });
    expect(deniedCreate.status).toBe(401);
    expect(deniedCreate.body.error.code).toBe('AUTH_REQUIRED');

    const deniedLogin = await api()
      .post(`${base}/auth/login`)
      .send({ email: CUSTOMER_EMAIL, password: PASSWORD });
    expect(deniedLogin.status).toBe(401);
    expect(deniedLogin.body.error.code).toBe('AUTH_INVALID');

    // Verification is a one-time dependency.
    await api().post(`${base}/auth/verify-email`).send({ token: deliveredToken }).expect(200);
    await api().post(`${base}/auth/verify-email`).send({ token: deliveredToken }).expect(401);

    const login = await api()
      .post(`${base}/auth/login`)
      .send({ email: CUSTOMER_EMAIL, password: PASSWORD })
      .expect(200);
    expect(login.body.data.user.status).toBe('active');
    expect(login.body.data.user.emailVerified).toBe(true);
    customer = {
      accessToken: login.body.data.accessToken as string,
      userId: login.body.data.user.id as string,
    };

    const me = await api().get(`${base}/me`).set(auth(customer.accessToken)).expect(200);
    expect(me.body.data.role).toBe('customer');

    // Customer self-service profile is lazily created and writable.
    const initialProfile = await api()
      .get(`${base}/customer/profile`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(initialProfile.body.data.firstName).toBeNull();

    const location = await api()
      .post(`${base}/locations`)
      .set(auth(customer.accessToken))
      .send({
        label: 'المنزل',
        address_text: 'مدينة نصر، القاهرة',
        city: 'القاهرة',
        latitude: 30.04,
        longitude: 31.24,
      })
      .expect(201);
    locationId = location.body.data.id as string;

    const updated = await api()
      .patch(`${base}/customer/profile`)
      .set(auth(customer.accessToken))
      .send({
        first_name: 'منى',
        last_name: 'أحمد',
        preferred_location_id: locationId,
      })
      .expect(200);
    expect(updated.body.data.firstName).toBe('منى');
    expect(updated.body.data.lastName).toBe('أحمد');
    expect(updated.body.data.displayName).toBe('منى أحمد');
    expect(updated.body.data.preferredLocationId).toBe(locationId);

    const readback = await api()
      .get(`${base}/customer/profile`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(readback.body.data.preferredLocationId).toBe(locationId);

    // Preferences cannot reference another customer's location (IDOR-safe).
    const other = await registerAndVerify('customer', OTHER_CUSTOMER_EMAIL);
    otherCustomer = other;
    const foreignLocation = await api()
      .patch(`${base}/customer/profile`)
      .set(auth(other.accessToken))
      .send({ preferred_location_id: locationId });
    expect(foreignLocation.status).toBe(404);
  });

  it('technician onboarding is pending until verification, admin verification activates discovery, and role boundaries hold', async () => {
    // Negative control: an otherwise discoverable profile is NOT public while
    // its verification is pending.
    const pendingTechnician = await onboardTechnician(PENDING_TECHNICIAN_EMAIL, {
      withService: true,
      verify: false,
    });
    const pendingRow = await api()
      .get(`${base}/admin/technicians`)
      .set(auth(adminToken))
      .query({ q: PENDING_TECHNICIAN_EMAIL })
      .expect(200);
    expect(pendingRow.body.data[0]?.verificationStatus).toBe('pending');
    const hiddenBeforeVerification = await api()
      .get(`${base}/technicians`)
      .query({ service_id: baseline.serviceId })
      .expect(200);
    expect(hiddenBeforeVerification.body.data.map((t: { id: string }) => t.id)).not.toContain(
      pendingTechnician.profileId,
    );

    technician = await onboardTechnician(TECHNICIAN_EMAIL, { withService: true });

    const self = await api()
      .get(`${base}/technician/profile`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(self.body.data.verificationStatus).toBe('verified');
    expect(self.body.data.availabilityStatus).toBe('available');

    const discovered = await api()
      .get(`${base}/technicians`)
      .query({ service_id: baseline.serviceId, availability: 'available' })
      .expect(200);
    expect(discovered.body.data.map((t: { id: string }) => t.id)).toContain(technician.profileId);

    // Wrong-role access is rejected by the server, never by client claims.
    const customerEditingTechnician = await api()
      .patch(`${base}/technician/profile`)
      .set(auth(customer.accessToken))
      .send({ display_name: 'hijack' });
    expect(customerEditingTechnician.status).toBe(401);

    const technicianCreatingRequest = await api()
      .post(`${base}/service-requests`)
      .set(auth(technician.accessToken))
      .send({
        technician_id: technician.profileId,
        appliance_category_id: baseline.categoryId,
        service_id: baseline.serviceId,
        problem_description: 'must be rejected',
        location_id: locationId,
      });
    expect(technicianCreatingRequest.status).toBe(401);

    // Admin verification is an auditable action.
    const audit = await api()
      .get(`${base}/admin/audit-logs`)
      .set(auth(adminToken))
      .query({ entity_type: 'technician_verification' })
      .expect(200);
    expect(
      audit.body.data.some(
        (entry: { entityId: string; action: string }) =>
          entry.entityId === technician.profileId && entry.action === 'admin.verification.verified',
      ),
    ).toBe(true);

    // Cross-tenant setup: a second verified technician for the ownership check.
    otherTechnician = await onboardTechnician(OTHER_TECHNICIAN_EMAIL, { withService: false });
  });

  it('request -> discovery assignment -> accept -> on_the_way -> in_progress -> complete is visible to customer, technician, and admin with correct ownership', async () => {
    const created = await api()
      .post(`${base}/service-requests`)
      .set(auth(customer.accessToken))
      .send({
        technician_id: technician.profileId,
        appliance_category_id: baseline.categoryId,
        service_id: baseline.serviceId,
        problem_description: 'الغسالة لا تدور بعد بدء التشغيل',
        location_id: locationId,
      })
      .expect(201);
    const requestId = created.body.data.id as string;
    expect(created.body.data.status).toBe('pending');
    expect(created.body.data.technicianId).toBe(technician.profileId);

    // Customer view: list contains the request.
    const customerList = await api()
      .get(`${base}/service-requests`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(customerList.body.data.map((r: { id: string }) => r.id)).toContain(requestId);

    // Technician view: the pending targeted request is visible before accept.
    const techInbox = await api()
      .get(`${base}/technician/requests`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(techInbox.body.data.map((r: { id: string }) => r.id)).toContain(requestId);

    // Ownership boundaries: another customer cannot read it; another
    // technician cannot accept it; a customer cannot perform technician work.
    const foreignDetail = await api()
      .get(`${base}/service-requests/${requestId}`)
      .set(auth(otherCustomer.accessToken));
    expect(foreignDetail.status).toBe(404);

    const foreignAccept = await api()
      .post(`${base}/service-requests/${requestId}/accept`)
      .set(auth(otherTechnician.accessToken));
    expect(foreignAccept.status).toBe(404);

    const customerAccept = await api()
      .post(`${base}/service-requests/${requestId}/accept`)
      .set(auth(customer.accessToken));
    expect(customerAccept.status).toBe(401);

    const customerCannotStart = await api()
      .post(`${base}/service-requests/${requestId}/start`)
      .set(auth(customer.accessToken));
    expect(customerCannotStart.status).toBe(401);

    // Technician lifecycle.
    const accepted = await api()
      .post(`${base}/service-requests/${requestId}/accept`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(accepted.body.data.status).toBe('accepted');

    await api()
      .post(`${base}/service-requests/${requestId}/accept`)
      .set(auth(technician.accessToken))
      .expect(409);

    const onTheWay = await api()
      .post(`${base}/service-requests/${requestId}/start`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(onTheWay.body.data.status).toBe('on_the_way');

    const inProgress = await api()
      .post(`${base}/service-requests/${requestId}/start`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(inProgress.body.data.status).toBe('in_progress');

    const completed = await api()
      .post(`${base}/service-requests/${requestId}/complete`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(completed.body.data.status).toBe('completed');

    await api()
      .post(`${base}/service-requests/${requestId}/complete`)
      .set(auth(technician.accessToken))
      .expect(409);

    // Customer completion view + bounded status history.
    const customerView = await api()
      .get(`${base}/service-requests/${requestId}`)
      .set(auth(customer.accessToken))
      .expect(200);
    expect(customerView.body.data.status).toBe('completed');
    expect(
      (customerView.body.data.history as Array<{ toStatus: string }>).map((h) => h.toStatus),
    ).toEqual(['pending', 'accepted', 'on_the_way', 'in_progress', 'completed']);

    const customerCompleted = await api()
      .get(`${base}/service-requests`)
      .set(auth(customer.accessToken))
      .query({ status: 'completed' })
      .expect(200);
    expect(customerCompleted.body.data.map((r: { id: string }) => r.id)).toContain(requestId);

    // Technician completion view + server-derived stats.
    const techCompleted = await api()
      .get(`${base}/technician/requests`)
      .set(auth(technician.accessToken))
      .query({ status: 'completed' })
      .expect(200);
    expect(techCompleted.body.data.map((r: { id: string }) => r.id)).toContain(requestId);

    const stats = await api()
      .get(`${base}/technician/stats`)
      .set(auth(technician.accessToken))
      .expect(200);
    expect(stats.body.data.completedCount).toBe(1);
    expect(stats.body.data.completedServicesCount).toBe(1);

    // Admin visibility: the completed request is listed with both parties.
    const adminView = await api()
      .get(`${base}/admin/service-requests`)
      .set(auth(adminToken))
      .query({ status: 'completed' })
      .expect(200);
    const adminRow = (
      adminView.body.data as Array<{
        id: string;
        status: string;
        customer: { email: string };
        technician: { id: string; displayName: string };
      }>
    ).find((row) => row.id === requestId);
    expect(adminRow).toBeDefined();
    expect(adminRow?.status).toBe('completed');
    expect(adminRow?.customer.email).toBe(CUSTOMER_EMAIL);
    expect(adminRow?.technician.id).toBe(technician.profileId);
    expect(adminRow?.technician.displayName).toBe('فني رحلة الخبير');

    // The customer token cannot reach admin surfaces.
    const customerAdminList = await api()
      .get(`${base}/admin/service-requests`)
      .set(auth(customer.accessToken));
    expect(customerAdminList.status).toBe(401);

    // Persisted state is authoritative, not just the HTTP response.
    const persisted = await prisma.serviceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: {
        status: true,
        customerId: true,
        technician: { select: { userId: true, completedServicesCount: true } },
      },
    });
    expect(persisted.status).toBe('completed');
    expect(persisted.customerId).toBe(customer.userId);
    expect(persisted.technician?.userId).toBe(technician.userId);
    expect(persisted.technician?.completedServicesCount).toBe(1);
  });
});
