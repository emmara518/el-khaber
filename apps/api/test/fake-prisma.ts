/**
 * In-memory Prisma client used by the e2e tests. Only the surface
 * actually touched by the auth flow is implemented. This is test-only
 * code and never loaded in production.
 *
 * Source: Task #002 §16 (Real Test Infrastructure).
 */

import { randomUUID } from 'node:crypto';

type Role = 'customer' | 'technician' | 'merchant';
type Status = 'active' | 'suspended' | 'pending' | 'deleted';

interface UserRow {
  id: string;
  phone: string | null;
  email: string | null;
  passwordHash: string;
  role: Role;
  status: Status;
  phoneVerified: boolean;
  emailVerified: boolean;
  emailChangePending?: boolean;
  tokenVersion?: number;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface RefreshRow {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

interface AdminRow {
  id: string;
  email: string;
  passwordHash: string;
  role: 'super_admin' | 'operations_admin' | 'content_admin' | 'support_admin';
  status: Status;
  tokenVersion?: number;
  mfaSecretEncrypted?: string | null;
  mfaEnabledAt?: Date | null;
  mfaLastUsedCounter?: number | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface AdminMfaRecoveryRow {
  id: string;
  adminId: string;
  codeHash: string;
  usedAt: Date | null;
  createdAt: Date;
}

interface AdminRefreshRow {
  id: string;
  adminId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

interface PasswordResetRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface SignupVerificationRow {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface EmailVerificationRow {
  id: string;
  userId: string;
  newEmail: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface RateLimitBucketRow {
  id: string;
  policy: string;
  identifier: string;
  windowStart: Date;
  count: number;
  createdAt: Date;
  updatedAt: Date;
}

// -----------------------------------------------------------------------------
// Catalog / content models (Task 10E). Only the surface actually used by
// the catalog services is implemented.
// -----------------------------------------------------------------------------

export type PublishStatus = 'draft' | 'review' | 'published' | 'archived';
export type VerificationStatusValue = 'pending' | 'verified' | 'rejected' | 'suspended';
export type AvailabilityStatusValue = 'available' | 'busy' | 'unavailable';
export type ServiceRequestStatusValue =
  | 'pending'
  | 'accepted'
  | 'on_the_way'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

interface ApplianceCategoryRow {
  id: string;
  nameAr: string;
  slug: string;
  iconUrl: string | null;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
}

interface FaultRow {
  id: string;
  applianceCategoryId: string;
  nameAr: string;
  slug: string;
  severityLevel: string | null;
  summaryAr: string;
  guidanceAr: string;
  safetyNoteAr: string | null;
  whenToCallTechnicianAr: string | null;
  publishStatus: PublishStatus;
  sortOrder: number;
  updatedAt: Date;
}

interface ServiceRow {
  id: string;
  applianceCategoryId: string;
  nameAr: string;
  slug: string;
  descriptionAr: string | null;
  isActive: boolean;
  sortOrder: number;
}

interface LocationRow {
  id: string;
  userId: string | null;
  label: string | null;
  addressText: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
}

interface ServiceRequestRow {
  id: string;
  customerId: string;
  technicianId: string | null;
  applianceCategoryId: string;
  serviceId: string | null;
  faultId: string | null;
  status: ServiceRequestStatusValue;
  problemTitle: string | null;
  problemDescription: string;
  locationId: string;
  scheduledAt: Date | null;
  createdAt: Date;
  acceptedAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  updatedAt: Date;
}

interface ServiceRequestStatusHistoryRow {
  id: string;
  serviceRequestId: string;
  fromStatus: ServiceRequestStatusValue | null;
  toStatus: ServiceRequestStatusValue;
  changedByUserId: string | null;
  note: string | null;
  createdAt: Date;
}

export type ProductStatusValue = 'active' | 'suspended';

interface MerchantProfileRow {
  id: string;
  userId: string;
  businessName: string | null;
  bio: string | null;
  logoUrl: string | null;
  contactPhone: string | null;
  locationId: string | null;
  verificationStatus: VerificationStatusValue;
  createdAt: Date;
  updatedAt: Date;
}

interface ProductRow {
  id: string;
  merchantId: string;
  nameAr: string;
  slug: string;
  descriptionAr: string | null;
  price: number | null;
  stockQuantity: number | null;
  imageUrl: string | null;
  status: ProductStatusValue;
  createdAt: Date;
  updatedAt: Date;
}

interface ConversationRow {
  id: string;
  serviceRequestId: string | null;
  productId: string | null;
  initiatorUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
}

interface ConversationParticipantRow {
  id: string;
  conversationId: string;
  userId: string;
  roleSnapshot: string | null;
  joinedAt: Date;
}

interface MessageRow {
  id: string;
  conversationId: string;
  senderUserId: string;
  messageType: 'text';
  body: string | null;
  createdAt: Date;
  readAt: Date | null;
}

interface ReviewRow {
  id: string;
  serviceRequestId: string;
  customerId: string;
  technicianId: string;
  rating: number;
  comment: string | null;
  problemResolved: boolean | null;
  createdAt: Date;
  updatedAt: Date;
}

interface NotificationRow {
  id: string;
  userId: string;
  type: string;
  titleAr: string;
  bodyAr: string;
  dataJson: Record<string, unknown> | null;
  readAt: Date | null;
  createdAt: Date;
}

interface NotificationPreferenceRow {
  userId: string;
  requestStatus: boolean;
  subscription: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentMethodValue = 'instapay' | 'vodafone_cash';
export type PaymentSubmissionStatusValue = 'pending' | 'approved' | 'rejected';

interface PaymentMethodConfigRow {
  id: string;
  method: PaymentMethodValue;
  accountIdentifier: string;
  displayName: string;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface SubscriptionPlanRow {
  id: string;
  role: 'customer' | 'technician' | 'merchant';
  code: string;
  nameAr: string;
  nameEn: string | null;
  billingInterval: string;
  price: number;
  currency: string;
  isActive: boolean;
  sortOrder: number;
}

interface SubscriptionRow {
  id: string;
  userId: string;
  planId: string;
  status: 'pending' | 'trialing' | 'active' | 'past_due' | 'cancelled' | 'expired';
  startedAt: Date;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelledAt: Date | null;
  renewalEnabled: boolean;
  providerReference: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** plan_entitlements join (admin plan-management). */
interface PlanEntitlementRow {
  planId: string;
  entitlementId: string;
  limitValue: number | null;
}

interface PaymentSubmissionRow {
  id: string;
  userId: string;
  planId: string;
  amount?: number;
  currency?: string;
  subscriptionId: string | null;
  method: PaymentMethodValue;
  transferReference: string;
  proofStorageKey: string | null;
  status: PaymentSubmissionStatusValue;
  reviewedByAdminId: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ServiceRequestMediaRow {
  id: string;
  serviceRequestId: string;
  uploadedByUserId: string | null;
  storageKey: string;
  mimeType: string;
  fileSize: number;
  createdAt: Date;
}

interface EntitlementGrantRow {
  id: string;
  userId: string;
  entitlementId: string;
  grantedByAdminId: string | null;
  createdAt: Date;
}interface EntitlementRow {
  id: string;
  code: string;
  nameAr: string;
  descriptionAr: string | null;
  featureGroup: string;
  isActive: boolean;
}

interface AuditLogRow {
  id: string;
  actorUserId: string | null;
  actorAdminId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: Date;
}

interface AreaRow {
  id: string;
  technicianId: string;
  labelAr: string;
  latitude: number | null;
  longitude: number | null;
  createdAt: Date;
  updatedAt: Date;
}

interface TechnicianServiceRow {
  technicianId: string;
  serviceId: string;
  priceFrom: number | null;
  isActive: boolean;
}

interface TechnicianProfileRow {
  id: string;
  userId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  verificationStatus: VerificationStatusValue;
  availabilityStatus: AvailabilityStatusValue;
  experienceYears: number;
  completedServicesCount: number;
  ratingAverage: number | null;
  ratingCount: number;
}

interface CustomerProfileRow {
  id: string;
  userId: string;
  avatarUrl: string | null;
}

/** Apply a Prisma-style `select` map to a row (top-level keys only). */
function applySelect<T extends Record<string, unknown>>(
  row: T,
  select: Record<string, unknown> | undefined,
): T {
  if (select === undefined) {
    return row;
  }
  const picked: Record<string, unknown> = {};
  for (const key of Object.keys(select)) {
    // Nested select objects (relation includes) are honored as "include
    // the relation" — the fake returns the full nested row.
    if (select[key] && key in row) {
      picked[key] = row[key];
    }
  }
  return picked as T;
}

/**
 * Product select projection: resolves the `merchant` relation to a minimal
 * `{ businessName }` (the public store read model). The fake ProductRow has
 * no `merchant` key, so it is attached here rather than by `applySelect`.
 */
function applyProductSelect(
  row: ProductRow,
  select: Record<string, unknown> | undefined,
  merchantProfiles: MerchantProfileRow[],
): Record<string, unknown> {
  const picked = applySelect(row as unknown as Record<string, unknown>, select);
  if (select !== undefined && select['merchant'] !== undefined) {
    const profile = merchantProfiles.find((m) => m.id === row.merchantId);
    picked['merchant'] = { businessName: profile?.businessName ?? null };
  }
  return picked;
}

function textContains(value: string | null, needle: string): boolean {
  return value !== null && value.includes(needle);
}

function includesTextFilter(
  row: Record<string, unknown>,
  or: Array<Record<string, { contains?: string; mode?: string }>> | undefined,
): boolean {
  if (or === undefined) {
    return true;
  }
  return or.some((branch) => {
    for (const [field, filter] of Object.entries(branch)) {
      if (!textContains((row[field] as string | null) ?? null, filter.contains ?? '')) {
        return false;
      }
    }
    return true;
  });
}

class FakePrismaClient {
  users: UserRow[] = [];
  refreshTokens: RefreshRow[] = [];
  passwordResetTokens: PasswordResetRow[] = [];
  emailVerificationTokens: EmailVerificationRow[] = [];
  signupVerificationTokens: SignupVerificationRow[] = [];
  adminUsers: AdminRow[] = [];
  adminRefreshTokens: AdminRefreshRow[] = [];
  adminMfaRecoveryCodes: AdminMfaRecoveryRow[] = [];
  rateLimitBuckets: RateLimitBucketRow[] = [];
  applianceCategories: ApplianceCategoryRow[] = [];
  faults: FaultRow[] = [];
  services: ServiceRow[] = [];
  faultServiceLinks: FaultServiceLinkRow[] = [];
  technicianServices: TechnicianServiceRow[] = [];
  areaRows: AreaRow[] = [];
  technicianProfiles: TechnicianProfileRow[] = [];
  customerProfiles: CustomerProfileRow[] = [];
  locations: LocationRow[] = [];
  serviceRequests: ServiceRequestRow[] = [];
  serviceRequestStatusHistoryStore: ServiceRequestStatusHistoryRow[] = [];
  serviceRequestMediaRows: ServiceRequestMediaRow[] = [];
  merchantProfiles: MerchantProfileRow[] = [];
  products: ProductRow[] = [];
  subscriptionPlans: SubscriptionPlanRow[] = [];
  subscriptions: SubscriptionRow[] = [];
  planEntitlementRows: PlanEntitlementRow[] = [];
  entitlements: EntitlementRow[] = [];
  entitlementGrantRows: EntitlementGrantRow[] = [];
  paymentMethodConfigs: PaymentMethodConfigRow[] = [];
  paymentSubmissionRows: PaymentSubmissionRow[] = [];
  auditLogRows: AuditLogRow[] = [];
  conversations: ConversationRow[] = [];
  conversationParticipants: ConversationParticipantRow[] = [];
  messageRows: MessageRow[] = [];
  reviewRows: ReviewRow[] = [];
  reviewTagRows: Array<{ id: string; code: string; labelAr: string; isActive: boolean }> = [];
  reviewTagAssignmentRows: Array<{ reviewId: string; tagId: string }> = [];
  notificationRows: NotificationRow[] = [];
  notificationPreferenceRows: NotificationPreferenceRow[] = [];

  $connect(): Promise<void> {
    return Promise.resolve();
  }

  $disconnect(): Promise<void> {
    return Promise.resolve();
  }

  $queryRaw<T = unknown>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> {
    const sql = strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), '');
    if (sql.includes('INSERT INTO "rate_limit_buckets"') && sql.includes('ON CONFLICT')) {
      const idVal = values[0] as string;
      const policyVal = values[1] as string;
      const identifierVal = values[2] as string;
      const windowStartVal = values[3] as Date;
      const updatedAtVal = values[4] as Date;
      const countVal = 1;

      const existing = this.rateLimitBuckets.find(
        (b) =>
          b.policy === policyVal &&
          b.identifier === identifierVal &&
          b.windowStart.getTime() === windowStartVal.getTime(),
      );

      if (existing) {
        existing.count += countVal;
        existing.updatedAt = updatedAtVal ?? new Date();
        return Promise.resolve([{ count: existing.count }] as unknown as T[]);
      } else {
        const newBucket: RateLimitBucketRow = {
          id: idVal,
          policy: policyVal,
          identifier: identifierVal,
          windowStart: windowStartVal,
          count: countVal,
          createdAt: new Date(),
          updatedAt: updatedAtVal ?? new Date(),
        };
        this.rateLimitBuckets.push(newBucket);
        return Promise.resolve([{ count: countVal }] as unknown as T[]);
      }
    }
    if (sql.includes('FROM "service_requests"') && sql.includes('FOR UPDATE')) {
      const id = String(values[0]);
      const request = this.serviceRequests.find((row) => row.id === id);
      return Promise.resolve(
        (request === undefined ? [] : [{ status: request.status }]) as unknown as T[],
      );
    }
    if (sql.includes('_prisma_migrations')) {
      return Promise.resolve([{ pending: 0 }] as unknown as T[]);
    }
    if (sql.includes('FROM "users"')) {
      return Promise.resolve([{ count: 1 }] as unknown as T[]);
    }
    return Promise.resolve([{ '?column?': 1 }] as unknown as T[]);
  }

  $queryRawUnsafe<T = unknown>(sql: string, ..._values: unknown[]): Promise<T[]> {
    // Single-roundtrip merged readiness statement (READINESS_SQL). It embeds
    // the pending-migrations check, the users readability proof, the runtime
    // role query, and the required-schema query in ONE statement, so this
    // branch must be matched BEFORE the historical per-statement branches
    // (the SQL contains 'rejectedEnum', 'pg_class' AND '_prisma_migrations').
    if (sql.includes('WITH "pending_migrations"')) {
      return Promise.resolve([
        {
          pending: 0,
          usersCount: 1,
          currentUser: 'khabir_test',
          usersOwner: 'khabir_test',
          usersRls: true,
          usersForceRls: false,
          bypassRls: false,
          isSuperuser: true,
          canSelect: true,
          schemaUsers: true,
          schemaServiceRequests: true,
          schemaKycSubmissions: true,
          schemaKycDocuments: true,
          schemaSignupVerificationTokens: true,
          schemaRejectedEnum: true,
        },
      ] as unknown as T[]);
    }
    if (sql.includes('rejectedEnum')) {
      return Promise.resolve([
        {
          users: true,
          serviceRequests: true,
          kycSubmissions: true,
          kycDocuments: true,
          signupVerificationTokens: true,
          rejectedEnum: true,
        },
      ] as unknown as T[]);
    }
    // Single-roundtrip admin metrics statement (METRICS_SQL): the ten
    // dashboard counts composed as scalar subqueries. Mirror the previous
    // parallel count() results over the fake's in-memory rows.
    if (sql.includes('verifiedTechnicians')) {
      return Promise.resolve([
        {
          usersCount: this.users.length,
          techniciansCount: this.technicianProfiles.length,
          merchantsCount: this.merchantProfiles.length,
          pendingServiceRequests: this.serviceRequests.filter((r) => r.status === 'pending').length,
          activeServiceRequests: this.serviceRequests.filter(
            (r) => r.status === 'accepted' || r.status === 'on_the_way' || r.status === 'in_progress',
          ).length,
          completedServiceRequests: this.serviceRequests.filter(
            (r) => r.status === 'completed',
          ).length,
          cancelledServiceRequests: this.serviceRequests.filter(
            (r) => r.status === 'cancelled',
          ).length,
          activeSubscriptions: this.subscriptions.filter((s) => s.status === 'active').length,
          verifiedTechnicians: this.technicianProfiles.filter(
            (t) => t.verificationStatus === 'verified',
          ).length,
          verifiedMerchants: this.merchantProfiles.filter(
            (m) => m.verificationStatus === 'verified',
          ).length,
        },
      ] as unknown as T[]);
    }
    if (sql.includes('pg_class') && sql.includes("'public.users'")) {
      return Promise.resolve([
        {
          currentUser: 'khabir_test',
          usersOwner: 'khabir_test',
          usersRls: true,
          usersForceRls: false,
          bypassRls: false,
          isSuperuser: true,
          canSelect: true,
        },
      ] as unknown as T[]);
    }
    if (sql.includes('_prisma_migrations')) {
      return Promise.resolve([{ pending: 0 }] as unknown as T[]);
    }
    if (sql.includes('FROM "users"')) {
      return Promise.resolve([{ count: 1 }] as unknown as T[]);
    }
    return Promise.resolve([{ '?column?': 1 }] as unknown as T[]);
  }

  $executeRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<number> {
    const sql = strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), '');
    if (sql.includes('UPDATE "technician_profiles"') && sql.includes('completed_services_count')) {
      if (sql.includes('GREATEST')) {
        const delta = Number(values[0]);
        const id = String(values[1]);
        const row = this.technicianProfiles.find((profile) => profile.id === id);
        if (row !== undefined) {
          row.completedServicesCount = Math.max(0, row.completedServicesCount + delta);
          return Promise.resolve(1);
        }
        return Promise.resolve(0);
      }
      const id = String(values[0]);
      const row = this.technicianProfiles.find((profile) => profile.id === id);
      if (row !== undefined) {
        row.completedServicesCount += 1;
        return Promise.resolve(1);
      }
      return Promise.resolve(0);
    }
    return Promise.resolve(0);
  }

  /**
   * Mirrors the real `PrismaService.isConnected()` so the readiness
   * probe does not throw on the fake.
   */
  isConnected(): boolean {
    return true;
  }

  /**
   * Transaction support. The fake executes the callback synchronously
   * against `this`, so all model methods see the same in-memory state.
   * This is sufficient for the auth e2e suite which only tests single
   * transactions. A production transaction client would rollback on
   * exception; the fake propagates the error and the caller can choose
   * to swallow it.
   */
  $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    return fn(this);
  }

  user = {
    findFirst: async (args: {
      where: {
        OR?: Array<{ phone?: string } | { email?: string } | { id: string }>;
        id?: string;
        email?: string;
        phone?: string;
      };
    }): Promise<UserRow | null> => {
      if (args.where.id !== undefined) {
        return this.users.find((u) => u.id === args.where.id) ?? null;
      }
      if (args.where.email !== undefined) {
        return this.users.find((u) => u.email === args.where.email) ?? null;
      }
      if (args.where.phone !== undefined) {
        return this.users.find((u) => u.phone === args.where.phone) ?? null;
      }
      for (const u of this.users) {
        for (const cond of args.where.OR ?? []) {
          if ('phone' in cond && cond.phone !== undefined && u.phone === cond.phone) {
            return u;
          }
          if ('email' in cond && cond.email !== undefined && u.email === cond.email) {
            return u;
          }
        }
      }
      return null;
    },
    findUnique: async (args: {
      where: { id?: string; phone?: string; email?: string };
      select?: Record<string, unknown>;
    }): Promise<UserRow | null> => {
      const found = this.users.find(
        (u) =>
          (args.where.id !== undefined && u.id === args.where.id) ||
          (args.where.phone !== undefined && u.phone === args.where.phone) ||
          (args.where.email !== undefined && u.email === args.where.email),
      );
      // Prisma returns null (never undefined) when no row matches.
      if (found === undefined) {
        return null;
      }
      // GET /me projection (AUTH_USER_PROFILE_SELECT): the three 1:1 role
      // profiles ride along with the row so the role-appropriate avatar is
      // resolved without a second query. Callers without a select (update
      // flows) receive the unchanged full row.
      if (
        args.select === undefined ||
        (args.select['customerProfile'] === undefined &&
          args.select['technicianProfile'] === undefined &&
          args.select['merchantProfile'] === undefined)
      ) {
        return found;
      }
      const row: Record<string, unknown> = { ...found } as unknown as Record<string, unknown>;
      if (args.select['customerProfile'] !== undefined) {
        const profile = this.customerProfiles.find((c) => c.userId === found.id);
        row['customerProfile'] = profile === undefined ? null : { avatarUrl: profile.avatarUrl };
      }
      if (args.select['technicianProfile'] !== undefined) {
        const profile = this.technicianProfiles.find((t) => t.userId === found.id);
        row['technicianProfile'] = profile === undefined ? null : { avatarUrl: profile.avatarUrl };
      }
      if (args.select['merchantProfile'] !== undefined) {
        const profile = this.merchantProfiles.find((m) => m.userId === found.id);
        row['merchantProfile'] = profile === undefined ? null : { logoUrl: profile.logoUrl };
      }
      return row as unknown as UserRow;
    },
    findUniqueOrThrow: async (args: { where: { id: string } }): Promise<UserRow> => {
      const u = this.users.find((x) => x.id === args.where.id);
      if (!u) {
        throw new Error('User not found');
      }
      return u;
    },
    findMany: async (args: {
      where: { id?: { in: string[] } };
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      const rows = this.users.filter(
        (u) => args.where.id === undefined || args.where.id.in.includes(u.id),
      );
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    create: async (args: {
      data: Omit<UserRow, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
    }): Promise<UserRow> => {
      const now = new Date();
      const row: UserRow = {
        id: args.data.id ?? randomUUID(),
        phone: args.data.phone,
        email: args.data.email,
        passwordHash: args.data.passwordHash,
        role: args.data.role,
        status: args.data.status,
        phoneVerified: args.data.phoneVerified ?? false,
        emailVerified: args.data.emailVerified ?? false,
        tokenVersion: args.data.tokenVersion ?? 0,
        lastLoginAt: args.data.lastLoginAt ?? null,
        createdAt: now,
        updatedAt: now,
      };
      this.users.push(row);
      return row;
    },
    update: async (args: {
      where: { id: string };
      data: Partial<UserRow>;
      select?: Record<string, unknown>;
    }): Promise<UserRow> => {
      const idx = this.users.findIndex((u) => u.id === args.where.id);
      if (idx < 0) {
        throw new Error('User not found');
      }
      this.users[idx] = { ...this.users[idx], ...args.data, updatedAt: new Date() };
      // Session-issuance projection (SESSION_USER_SELECT): the three 1:1
      // role profiles ride along with the updated row so the login path
      // resolves the avatar without a second query (mirrors findUnique).
      const select = args.select as Record<string, unknown> | undefined;
      if (
        select === undefined ||
        (select['customerProfile'] === undefined &&
          select['technicianProfile'] === undefined &&
          select['merchantProfile'] === undefined)
      ) {
        return this.users[idx];
      }
      const found = this.users[idx];
      const row: Record<string, unknown> = { ...found } as unknown as Record<string, unknown>;
      if (select['customerProfile'] !== undefined) {
        const profile = this.customerProfiles.find((c) => c.userId === found.id);
        row['customerProfile'] = profile === undefined ? null : { avatarUrl: profile.avatarUrl };
      }
      if (select['technicianProfile'] !== undefined) {
        const profile = this.technicianProfiles.find((t) => t.userId === found.id);
        row['technicianProfile'] = profile === undefined ? null : { avatarUrl: profile.avatarUrl };
      }
      if (select['merchantProfile'] !== undefined) {
        const profile = this.merchantProfiles.find((m) => m.userId === found.id);
        row['merchantProfile'] = profile === undefined ? null : { logoUrl: profile.logoUrl };
      }
      return row as unknown as UserRow;
    },
    updateMany: async (args: {
      where: { id?: string; email?: string };
      data: Partial<UserRow> & { tokenVersion?: { increment: number } | number };
    }): Promise<{ count: number }> => {
      let count = 0;
      this.users = this.users.map((u) => {
        const idMatch = args.where.id === undefined || u.id === args.where.id;
        const emailMatch = args.where.email === undefined || u.email === args.where.email;
        if (!idMatch || !emailMatch) return u;
        count += 1;
        const data = { ...args.data } as Partial<UserRow>;
        if (
          typeof args.data.tokenVersion === 'object' &&
          args.data.tokenVersion !== null &&
          'increment' in args.data.tokenVersion
        ) {
          data.tokenVersion = (u.tokenVersion ?? 0) + args.data.tokenVersion.increment;
        }
        return { ...u, ...data, updatedAt: new Date() };
      });
      return { count };
    },
    count: async (args?: {
      where?: {
        OR?: Array<{ email?: { contains?: string }; phone?: { contains?: string } }>;
        role?: string;
        status?: string;
      };
    }): Promise<number> => this.matchUsers(args?.where).length,
    findMany: async (args: {
      where?: {
        OR?: Array<{ email?: { contains?: string }; phone?: { contains?: string } }>;
        role?: string;
        status?: string;
      };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.matchUsers(args.where);
      rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
  };

  private matchUsers(where?: {
    OR?: Array<{ email?: { contains?: string }; phone?: { contains?: string } }>;
    role?: string;
    status?: string;
  }): UserRow[] {
    if (where === undefined) return [...this.users];
    return this.users.filter((u) => {
      if (where.role !== undefined && u.role !== where.role) return false;
      if (where.status !== undefined && u.status !== where.status) return false;
      if (where.OR !== undefined) {
        const hit = where.OR.some((branch) => {
          if (branch.email?.contains !== undefined) {
            if (
              u.email !== null &&
              u.email.toLowerCase().includes(branch.email.contains.toLowerCase())
            ) {
              return true;
            }
          }
          if (branch.phone?.contains !== undefined) {
            if (u.phone !== null && u.phone.includes(branch.phone.contains)) return true;
          }
          return false;
        });
        if (!hit) return false;
      }
      return true;
    });
  }

  refreshToken = {
    findUnique: async (args: {
      where: { tokenHash: string };
      include?: { user: boolean };
      select?: { user?: { select: Record<string, unknown> } };
    }): Promise<(RefreshRow & { user?: unknown }) | null> => {
      const r = this.refreshTokens.find((x) => x.tokenHash === args.where.tokenHash);
      if (!r) {
        return null;
      }
      const u = this.users.find((x) => x.id === r.userId);
      if (!u) {
        return null;
      }
      // Session-issuance projection (SESSION_USER_SELECT): the 1:1 role
      // profiles ride along with the user row (mirrors findUnique/update).
      if (args.select?.user !== undefined) {
        const profileSelect = args.select.user.select;
        const row: Record<string, unknown> = { ...u } as unknown as Record<string, unknown>;
        if (profileSelect['customerProfile'] !== undefined) {
          const profile = this.customerProfiles.find((c) => c.userId === u.id);
          row['customerProfile'] = profile === undefined ? null : { avatarUrl: profile.avatarUrl };
        }
        if (profileSelect['technicianProfile'] !== undefined) {
          const profile = this.technicianProfiles.find((t) => t.userId === u.id);
          row['technicianProfile'] =
            profile === undefined ? null : { avatarUrl: profile.avatarUrl };
        }
        if (profileSelect['merchantProfile'] !== undefined) {
          const profile = this.merchantProfiles.find((m) => m.userId === u.id);
          row['merchantProfile'] = profile === undefined ? null : { logoUrl: profile.logoUrl };
        }
        return {
          id: r.id,
          familyId: r.familyId,
          expiresAt: r.expiresAt,
          revokedAt: r.revokedAt,
          user: row,
        };
      }
      if (args.include?.user) {
        return { ...r, user: u };
      }
      return r;
    },
    create: async (args: { data: Omit<RefreshRow, 'id' | 'createdAt'> }): Promise<RefreshRow> => {
      const row: RefreshRow = {
        id: randomUUID(),
        userId: args.data.userId,
        tokenHash: args.data.tokenHash,
        familyId: args.data.familyId,
        expiresAt: args.data.expiresAt,
        revokedAt: args.data.revokedAt ?? null,
        revokedReason: args.data.revokedReason ?? null,
        userAgent: args.data.userAgent ?? null,
        ipAddress: args.data.ipAddress ?? null,
        createdAt: new Date(),
      };
      this.refreshTokens.push(row);
      return row;
    },
    update: async (args: {
      where: { id: string };
      data: Partial<RefreshRow>;
    }): Promise<RefreshRow> => {
      const idx = this.refreshTokens.findIndex((r) => r.id === args.where.id);
      if (idx < 0) {
        throw new Error('Refresh token not found');
      }
      this.refreshTokens[idx] = { ...this.refreshTokens[idx], ...args.data };
      return this.refreshTokens[idx];
    },
    updateMany: async (args: {
      where: { id?: string; familyId?: string; userId?: string; revokedAt: null };
      data: Partial<RefreshRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.refreshTokens = this.refreshTokens.map((r) => {
        const idMatch = args.where.id === undefined || r.id === args.where.id;
        const familyMatch = args.where.familyId === undefined || r.familyId === args.where.familyId;
        const userMatch = args.where.userId === undefined || r.userId === args.where.userId;
        if (idMatch && familyMatch && userMatch && r.revokedAt === null) {
          count += 1;
          return { ...r, ...args.data };
        }
        return r;
      });
      return { count };
    },
  };

  passwordResetToken = {
    findUnique: async (args: {
      where: { tokenHash: string };
      include?: { user: boolean };
    }): Promise<(PasswordResetRow & { user?: UserRow }) | null> => {
      const r = this.passwordResetTokens.find((x) => x.tokenHash === args.where.tokenHash);
      if (!r) {
        return null;
      }
      if (args.include?.user) {
        const u = this.users.find((x) => x.id === r.userId);
        if (!u) {
          return null;
        }
        return { ...r, user: u };
      }
      return r;
    },
    create: async (args: {
      data: Omit<PasswordResetRow, 'id' | 'createdAt' | 'usedAt'> & { usedAt?: Date | null };
    }): Promise<PasswordResetRow> => {
      const row: PasswordResetRow = {
        id: randomUUID(),
        userId: args.data.userId,
        tokenHash: args.data.tokenHash,
        expiresAt: args.data.expiresAt,
        usedAt: args.data.usedAt ?? null,
        createdAt: new Date(),
      };
      this.passwordResetTokens.push(row);
      return row;
    },
    update: async (args: {
      where: { id: string };
      data: Partial<PasswordResetRow>;
    }): Promise<PasswordResetRow> => {
      const idx = this.passwordResetTokens.findIndex((r) => r.id === args.where.id);
      if (idx < 0) {
        throw new Error('Password reset token not found');
      }
      this.passwordResetTokens[idx] = { ...this.passwordResetTokens[idx], ...args.data };
      return this.passwordResetTokens[idx];
    },
    updateMany: async (args: {
      where: { userId?: string; usedAt: null | Date };
      data: Partial<PasswordResetRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.passwordResetTokens = this.passwordResetTokens.map((r) => {
        const matchesUserId = args.where.userId === undefined || r.userId === args.where.userId;
        const matchesUsedAt =
          args.where.usedAt === null
            ? r.usedAt === null
            : args.where.usedAt instanceof Date
              ? r.usedAt !== null && r.usedAt.getTime() === args.where.usedAt.getTime()
              : true;
        if (matchesUserId && matchesUsedAt) {
          count += 1;
          return { ...r, ...args.data };
        }
        return r;
      });
      return { count };
    },
  };

  emailVerificationToken = {
    findUnique: async (args: {
      where: { tokenHash: string };
      include?: { user: boolean };
    }): Promise<(EmailVerificationRow & { user?: UserRow }) | null> => {
      const row = this.emailVerificationTokens.find((x) => x.tokenHash === args.where.tokenHash);
      if (!row) return null;
      if (args.include?.user) {
        const user = this.users.find((x) => x.id === row.userId);
        if (!user) return null;
        return { ...row, user };
      }
      return row;
    },
    create: async (args: {
      data: Omit<EmailVerificationRow, 'id' | 'createdAt' | 'usedAt'> & { usedAt?: Date | null };
    }): Promise<EmailVerificationRow> => {
      const row: EmailVerificationRow = {
        id: randomUUID(),
        userId: args.data.userId,
        newEmail: args.data.newEmail,
        tokenHash: args.data.tokenHash,
        expiresAt: args.data.expiresAt,
        usedAt: args.data.usedAt ?? null,
        createdAt: new Date(),
      };
      this.emailVerificationTokens.push(row);
      return row;
    },
    updateMany: async (args: {
      where: { id?: string; userId?: string; usedAt: null | Date; expiresAt?: { gt: Date } };
      data: Partial<EmailVerificationRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.emailVerificationTokens = this.emailVerificationTokens.map((row) => {
        const matchesId = args.where.id === undefined || row.id === args.where.id;
        const matchesUser = args.where.userId === undefined || row.userId === args.where.userId;
        const matchesUsed = args.where.usedAt === null ? row.usedAt === null : row.usedAt !== null;
        const matchesExpiry =
          args.where.expiresAt === undefined ||
          row.expiresAt.getTime() > args.where.expiresAt.gt.getTime();
        if (matchesId && matchesUser && matchesUsed && matchesExpiry) {
          count += 1;
          return { ...row, ...args.data };
        }
        return row;
      });
      return { count };
    },
  };
  signupVerificationToken = {
    findUnique: async (args: {
      where: { tokenHash: string };
    }): Promise<SignupVerificationRow | null> => {
      return this.signupVerificationTokens.find((x) => x.tokenHash === args.where.tokenHash) ?? null;
    },
    create: async (args: {
      data: Omit<SignupVerificationRow, 'id' | 'createdAt' | 'usedAt'> & { usedAt?: Date | null };
    }): Promise<SignupVerificationRow> => {
      const row: SignupVerificationRow = {
        id: randomUUID(),
        userId: args.data.userId,
        email: args.data.email,
        tokenHash: args.data.tokenHash,
        expiresAt: args.data.expiresAt,
        usedAt: args.data.usedAt ?? null,
        createdAt: new Date(),
      };
      this.signupVerificationTokens.push(row);
      return row;
    },
    updateMany: async (args: {
      where: { id?: string; userId?: string; usedAt: null | Date; expiresAt?: { gt: Date } };
      data: Partial<SignupVerificationRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.signupVerificationTokens = this.signupVerificationTokens.map((row) => {
        const matchesId = args.where.id === undefined || row.id === args.where.id;
        const matchesUser = args.where.userId === undefined || row.userId === args.where.userId;
        const matchesUsed = args.where.usedAt === null ? row.usedAt === null : row.usedAt !== null;
        const matchesExpiry =
          args.where.expiresAt === undefined ||
          row.expiresAt.getTime() > args.where.expiresAt.gt.getTime();
        if (matchesId && matchesUser && matchesUsed && matchesExpiry) {
          count += 1;
          return { ...row, ...args.data };
        }
        return row;
      });
      return { count };
    },
  };
  adminUser = {
    findUnique: async (args: {
      where: { id?: string; email?: string };
    }): Promise<AdminRow | null> => {
      return (
        this.adminUsers.find(
          (a) =>
            (args.where.id !== undefined && a.id === args.where.id) ||
            (args.where.email !== undefined && a.email === args.where.email),
        ) ?? null
      );
    },
    findUniqueOrThrow: async (args: { where: { id: string } }): Promise<AdminRow> => {
      const a = this.adminUsers.find((x) => x.id === args.where.id);
      if (!a) {
        throw new Error('Admin not found');
      }
      return a;
    },
    create: async (args: {
      data: Omit<AdminRow, 'id' | 'createdAt' | 'updatedAt'>;
    }): Promise<AdminRow> => {
      const now = new Date();
      const row: AdminRow = {
        id: randomUUID(),
        email: args.data.email,
        passwordHash: args.data.passwordHash,
        role: args.data.role,
        status: args.data.status,
        tokenVersion: args.data.tokenVersion ?? 0,
        mfaSecretEncrypted: args.data.mfaSecretEncrypted ?? null,
        mfaEnabledAt: args.data.mfaEnabledAt ?? null,
        mfaLastUsedCounter: args.data.mfaLastUsedCounter ?? null,
        lastLoginAt: args.data.lastLoginAt ?? null,
        createdAt: now,
        updatedAt: now,
      };
      this.adminUsers.push(row);
      return row;
    },
    update: async (args: { where: { id: string }; data: Partial<AdminRow> }): Promise<AdminRow> => {
      const idx = this.adminUsers.findIndex((a) => a.id === args.where.id);
      if (idx < 0) {
        throw new Error('Admin not found');
      }
      this.adminUsers[idx] = { ...this.adminUsers[idx], ...args.data, updatedAt: new Date() };
      return this.adminUsers[idx];
    },
    updateMany: async (args: {
      where: { id?: string; email?: string; OR?: Array<Record<string, unknown>> };
      data: Partial<AdminRow> & { tokenVersion?: number | { increment: number } };
    }): Promise<{ count: number }> => {
      let count = 0;
      this.adminUsers = this.adminUsers.map((admin) => {
        const idMatch = args.where.id === undefined || admin.id === args.where.id;
        const emailMatch = args.where.email === undefined || admin.email === args.where.email;
        const orMatch =
          args.where.OR === undefined ||
          args.where.OR.some((condition) => {
            if ('mfaLastUsedCounter' in condition && condition['mfaLastUsedCounter'] === null) {
              return admin.mfaLastUsedCounter === null || admin.mfaLastUsedCounter === undefined;
            }
            const lt = condition['mfaLastUsedCounter'] as { lt?: number } | undefined;
            return lt?.lt !== undefined && (admin.mfaLastUsedCounter ?? -1) < lt.lt;
          });
        if (!idMatch || !emailMatch || !orMatch) {
          return admin;
        }
        count += 1;
        const data = { ...args.data } as Partial<AdminRow>;
        if (typeof args.data.tokenVersion === 'object') {
          data.tokenVersion = (admin.tokenVersion ?? 0) + args.data.tokenVersion.increment;
        }
        return { ...admin, ...data, updatedAt: new Date() };
      });
      return { count };
    },
  };

  adminMfaRecoveryCode = {
    findFirst: async (args: {
      where: { adminId: string; codeHash: string; usedAt: null };
    }): Promise<AdminMfaRecoveryRow | null> =>
      this.adminMfaRecoveryCodes.find(
        (code) =>
          code.adminId === args.where.adminId &&
          code.codeHash === args.where.codeHash &&
          (args.where.usedAt !== null || code.usedAt === null),
      ) ?? null,
    updateMany: async (args: {
      where: { id: string; usedAt: null };
      data: Partial<AdminMfaRecoveryRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.adminMfaRecoveryCodes = this.adminMfaRecoveryCodes.map((code) => {
        if (code.id === args.where.id && (args.where.usedAt !== null || code.usedAt === null)) {
          count += 1;
          return { ...code, ...args.data };
        }
        return code;
      });
      return { count };
    },
  };

  adminRefreshToken = {
    findUnique: async (args: {
      where: { tokenHash: string };
      include?: { admin: boolean };
    }): Promise<(AdminRefreshRow & { admin?: AdminRow }) | null> => {
      const r = this.adminRefreshTokens.find((x) => x.tokenHash === args.where.tokenHash);
      if (!r) {
        return null;
      }
      if (args.include?.admin) {
        const a = this.adminUsers.find((x) => x.id === r.adminId);
        if (!a) {
          return null;
        }
        return { ...r, admin: a };
      }
      return r;
    },
    create: async (args: {
      data: Omit<AdminRefreshRow, 'id' | 'createdAt'>;
    }): Promise<AdminRefreshRow> => {
      const row: AdminRefreshRow = {
        id: randomUUID(),
        adminId: args.data.adminId,
        tokenHash: args.data.tokenHash,
        familyId: args.data.familyId,
        expiresAt: args.data.expiresAt,
        revokedAt: args.data.revokedAt ?? null,
        revokedReason: args.data.revokedReason ?? null,
        userAgent: args.data.userAgent ?? null,
        ipAddress: args.data.ipAddress ?? null,
        createdAt: new Date(),
      };
      this.adminRefreshTokens.push(row);
      return row;
    },
    update: async (args: {
      where: { id: string };
      data: Partial<AdminRefreshRow>;
    }): Promise<AdminRefreshRow> => {
      const idx = this.adminRefreshTokens.findIndex((r) => r.id === args.where.id);
      if (idx < 0) {
        throw new Error('Admin refresh token not found');
      }
      this.adminRefreshTokens[idx] = { ...this.adminRefreshTokens[idx], ...args.data };
      return this.adminRefreshTokens[idx];
    },
    updateMany: async (args: {
      where: { id?: string; familyId?: string; adminId?: string; revokedAt: null };
      data: Partial<AdminRefreshRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.adminRefreshTokens = this.adminRefreshTokens.map((r) => {
        const idMatch = args.where.id === undefined || r.id === args.where.id;
        const familyMatch = args.where.familyId === undefined || r.familyId === args.where.familyId;
        const adminMatch = args.where.adminId === undefined || r.adminId === args.where.adminId;
        if (idMatch && familyMatch && adminMatch && r.revokedAt === null) {
          count += 1;
          return { ...r, ...args.data };
        }
        return r;
      });
      return { count };
    },
  };

  rateLimitBucket = {
    findUnique: async (args: {
      where: {
        policy_identifier_windowStart: { policy: string; identifier: string; windowStart: Date };
      };
    }): Promise<RateLimitBucketRow | null> => {
      const { policy, identifier, windowStart } = args.where.policy_identifier_windowStart;
      return (
        this.rateLimitBuckets.find(
          (b) =>
            b.policy === policy &&
            b.identifier === identifier &&
            b.windowStart.getTime() === windowStart.getTime(),
        ) ?? null
      );
    },
    findMany: async (args?: {
      where?: { policy?: string; identifier?: string; windowStart?: { lt?: Date } };
    }): Promise<RateLimitBucketRow[]> => {
      return this.rateLimitBuckets.filter((b) => {
        if (args?.where?.policy !== undefined && b.policy !== args.where.policy) return false;
        if (args?.where?.identifier !== undefined && b.identifier !== args.where.identifier)
          return false;
        if (
          args?.where?.windowStart?.lt !== undefined &&
          b.windowStart.getTime() >= args.where.windowStart.lt.getTime()
        )
          return false;
        return true;
      });
    },
    count: async (args?: {
      where?: { policy?: string; identifier?: string; windowStart?: { lt?: Date } };
    }): Promise<number> => {
      return this.rateLimitBucket.findMany(args).then((r) => r.length);
    },
    deleteMany: async (args: {
      where: { policy?: string; identifier?: string; windowStart?: Date | { lt?: Date } };
    }): Promise<{ count: number }> => {
      const before = this.rateLimitBuckets.length;
      this.rateLimitBuckets = this.rateLimitBuckets.filter((b) => {
        if (args.where.policy !== undefined && b.policy !== args.where.policy) return true;
        if (args.where.identifier !== undefined && b.identifier !== args.where.identifier)
          return true;
        if (args.where.windowStart !== undefined) {
          if (args.where.windowStart instanceof Date) {
            if (b.windowStart.getTime() !== args.where.windowStart.getTime()) return true;
          } else if (args.where.windowStart.lt !== undefined) {
            if (b.windowStart.getTime() >= args.where.windowStart.lt.getTime()) return true;
          }
        }
        return false;
      });
      return { count: before - this.rateLimitBuckets.length };
    },
  };

  // -------------------------------------------------------------------------
  // Catalog / content models (Task 10E)
  // -------------------------------------------------------------------------

  applianceCategory = {
    findFirst: async (args: { where: { id: string } }): Promise<ApplianceCategoryRow | null> => {
      return this.applianceCategories.find((cat) => cat.id === args.where.id) ?? null;
    },
    findMany: async (args: {
      where?: { isActive?: boolean };
      orderBy?: Array<Record<string, string>>;
      take?: number;
    }): Promise<ApplianceCategoryRow[]> => {
      let rows = this.applianceCategories.filter(
        (c) => args.where?.isActive === undefined || c.isActive === args.where.isActive,
      );
      rows = [...rows].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr),
      );
      if (args.take !== undefined) {
        rows = rows.slice(0, args.take);
      }
      return rows;
    },
  };

  fault = {
    count: async (args: { where: FaultWhere }): Promise<number> => {
      return this.matchFaults(args.where).length;
    },
    findMany: async (args: {
      where: FaultWhere;
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.matchFaults(args.where);
      rows = [...rows].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    findFirst: async (args: {
      where: FaultWhere & { id: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.matchFaults(args.where).find((r) => r.id === args.where.id);
      return row === undefined
        ? null
        : applySelect(row as unknown as Record<string, unknown>, args.select);
    },
  };

  technicianServiceArea = {
    findMany: async (args: {
      where: { technicianId?: string };
    }): Promise<
      Array<{ id: string; labelAr: string; latitude: number | null; longitude: number | null }>
    > =>
      this.areaRows.filter(
        (a) => args.where.technicianId === undefined || a.technicianId === args.where.technicianId,
      ),
    findFirst: async (args: {
      where: { technicianId?: string; labelAr?: string };
    }): Promise<{
      id: string;
      labelAr: string;
      latitude: number | null;
      longitude: number | null;
    } | null> =>
      this.areaRows.find(
        (a) =>
          (args.where.technicianId === undefined || a.technicianId === args.where.technicianId) &&
          (args.where.labelAr === undefined || a.labelAr === args.where.labelAr),
      ) ?? null,
    create: async (args: {
      data: {
        technicianId: string;
        labelAr: string;
        latitude: number | null;
        longitude: number | null;
      };
    }): Promise<{ id: string; labelAr: string }> => {
      const now = new Date();
      const row = { id: randomUUID(), createdAt: now, updatedAt: now, ...args.data };
      this.areaRows.push(row as AreaRow);
      return { id: row.id, labelAr: row.labelAr, latitude: row.latitude, longitude: row.longitude };
    },
    update: async (args: {
      where: { id: string };
      data: { latitude?: number | null; longitude?: number | null };
    }): Promise<{ id: string }> => {
      const row = this.areaRows.find((a) => a.id === args.where.id);
      if (row === undefined) throw new Error('Area not found');
      row.latitude = args.data.latitude ?? row.latitude;
      row.longitude = args.data.longitude ?? row.longitude;
      row.updatedAt = new Date();
      return { id: row.id, labelAr: row.labelAr, latitude: row.latitude, longitude: row.longitude };
    },
    deleteMany: async (args: {
      where: { technicianId?: string; labelAr?: string };
    }): Promise<{ count: number }> => {
      const before = this.areaRows.length;
      this.areaRows = this.areaRows.filter(
        (a) =>
          !(
            (args.where.technicianId === undefined || a.technicianId === args.where.technicianId) &&
            (args.where.labelAr === undefined || a.labelAr === args.where.labelAr)
          ),
      );
      return { count: before - this.areaRows.length };
    },
  };

  technicianService = {
    findFirst: async (args: {
      where: { technicianId?: string; serviceId?: string };
    }): Promise<TechnicianServiceRow | null> =>
      this.technicianServices.find(
        (ts) =>
          (args.where.technicianId === undefined || ts.technicianId === args.where.technicianId) &&
          (args.where.serviceId === undefined || ts.serviceId === args.where.serviceId),
      ) ?? null,
    findMany: async (args: {
      where: { technicianId?: string };
      select?: Record<string, unknown>;
    }): Promise<Array<TechnicianServiceRow>> =>
      this.technicianServices.filter(
        (ts) =>
          (args as { where: { technicianId?: string | undefined } }).where.technicianId ===
            undefined ||
          ts.technicianId ===
            (args as { where: { technicianId?: string | undefined } }).where.technicianId,
      ),
    count: async (args: { where: { technicianId?: string } }): Promise<number> =>
      this.technicianServices.filter(
        (ts) =>
          args.where.technicianId === undefined || ts.technicianId === args.where.technicianId,
      ).length,
    create: async (args: {
      data: {
        technicianId: string;
        serviceId: string;
        priceFrom: number | null;
        isActive: boolean;
      };
    }): Promise<TechnicianServiceRow> => {
      const row = { ...args.data } as TechnicianServiceRow;
      this.technicianServices.push(row);
      return row;
    },
    deleteMany: async (args: {
      where: { technicianId?: string; serviceId?: string };
    }): Promise<{ count: number }> => {
      const before = this.technicianServices.length;
      this.technicianServices = this.technicianServices.filter(
        (ts) =>
          !(
            (args.where.technicianId === undefined ||
              ts.technicianId === args.where.technicianId) &&
            (args.where.serviceId === undefined || ts.serviceId === args.where.serviceId)
          ),
      );
      return { count: before - this.technicianServices.length };
    },
  };

  service = {
    findFirst: async (args: { where: { id: string } }): Promise<ServiceRow | null> => {
      return this.services.find((s) => s.id === args.where.id) ?? null;
    },
    count: async (args: { where: ServiceWhere }): Promise<number> =>
      this.matchServices(args.where).length,
    findMany: async (args: {
      where: ServiceWhere;
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.matchServices(args.where);
      rows = [...rows].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
  };

  technicianProfile = {
    create: async (_args: { data: { userId: string } }): Promise<TechnicianProfileRow> => {
      const now = new Date();
      // Persist the owner id (WP-01): owner-scoped updateMany lookups
      // match on (id, userId) after lazy creation.
      const row = { id: randomUUID(), userId: _args.data.userId, createdAt: now, updatedAt: now };
      this.technicianProfiles.push(row as TechnicianProfileRow);
      // Lazy-create surface — the caller uses the returned id + defaults
      // (pending verification, unavailable, zeroed counters).
      return { ...row } as unknown as TechnicianProfileRow;
    },
    count: async (args?: { where?: TechnicianWhere }): Promise<number> =>
      args?.where === undefined
        ? this.technicianProfiles.length
        : this.matchTechnicians(args.where).length,
    findMany: async (args: {
      where: TechnicianWhere;
      orderBy?: Array<Record<string, unknown>>;
      skip?: number;
      take?: number;
      include?: { services?: { where?: { isActive?: boolean } } };
    }): Promise<TechnicianWithServices[]> => {
      let rows = this.matchTechnicians(args.where);
      rows = [...rows].sort((a, b) => {
        const ra = a.ratingAverage ?? -1;
        const rb = b.ratingAverage ?? -1;
        if (rb !== ra) return rb - ra;
        if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) =>
        this.attachTechnicianServices(r, args.include?.services?.where?.isActive),
      );
    },
    findFirst: async (args: {
      where: TechnicianWhere & { id?: string };
      include?: { services?: { where?: { isActive?: boolean } } };
    }): Promise<TechnicianWithServices | null> => {
      const row = this.matchTechnicians(args.where).find(
        (r) => args.where.id === undefined || r.id === args.where.id,
      );
      return row === undefined
        ? null
        : this.attachTechnicianServices(row, args.include?.services?.where?.isActive);
    },
    update: async (args: {
      where: { id: string };
      data: Partial<TechnicianProfileRow>;
    }): Promise<TechnicianProfileRow> => {
      const idx = this.technicianProfiles.findIndex((t) => t.id === args.where.id);
      if (idx < 0) {
        throw new Error('Technician profile not found');
      }
      this.technicianProfiles[idx] = { ...this.technicianProfiles[idx], ...args.data };
      return this.technicianProfiles[idx];
    },
    updateMany: async (args: {
      where: { id?: string; userId?: string };
      data: Partial<TechnicianProfileRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.technicianProfiles = this.technicianProfiles.map((t) => {
        if (
          (args.where.id === undefined || t.id === args.where.id) &&
          (args.where.userId === undefined || t.userId === args.where.userId)
        ) {
          count += 1;
          return { ...t, ...args.data };
        }
        return t;
      });
      return { count };
    },
  };

  customerProfile = {
    findFirst: async (args: { where: { userId: string } }): Promise<CustomerProfileRow | null> => {
      return this.customerProfiles.find((c) => c.userId === args.where.userId) ?? null;
    },
    findMany: async (args: {
      where: { userId?: { in: string[] } };
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      const rows = this.customerProfiles.filter(
        (c) => args.where.userId === undefined || args.where.userId.in.includes(c.userId),
      );
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    upsert: async (args: {
      where: { userId: string };
      create: { userId: string; avatarUrl: string | null };
      update: { avatarUrl: string | null };
    }): Promise<CustomerProfileRow> => {
      const existing = this.customerProfiles.find((c) => c.userId === args.where.userId);
      if (existing !== undefined) {
        existing.avatarUrl = args.update.avatarUrl;
        return existing;
      }
      const row: CustomerProfileRow = {
        id: randomUUID(),
        userId: args.create.userId,
        avatarUrl: args.create.avatarUrl,
      };
      this.customerProfiles.push(row);
      return row;
    },
  };

  location = {
    findFirst: async (args: {
      where: { id: string; userId?: string };
    }): Promise<LocationRow | null> => {
      return (
        this.locations.find(
          (l) =>
            l.id === args.where.id &&
            (args.where.userId === undefined || l.userId === args.where.userId),
        ) ?? null
      );
    },
    findUnique: async (args: { where: { id: string } }): Promise<LocationRow | null> => {
      return this.locations.find((l) => l.id === args.where.id) ?? null;
    },
  };

  serviceRequest = {
    create: async (args: {
      data: Omit<
        ServiceRequestRow,
        'createdAt' | 'updatedAt' | 'acceptedAt' | 'startedAt' | 'completedAt' | 'cancelledAt'
      > &
        Partial<
          Pick<ServiceRequestRow, 'acceptedAt' | 'startedAt' | 'completedAt' | 'cancelledAt'>
        >;
      select?: Record<string, unknown>;
    }): Promise<ServiceRequestRow> => {
      const now = new Date();
      const row: ServiceRequestRow = {
        id: randomUUID(),
        acceptedAt: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
        ...args.data,
        // Real Prisma round-trips nullable columns as null (never undefined).
        problemTitle: args.data.problemTitle ?? null,
        serviceId: args.data.serviceId ?? null,
        faultId: args.data.faultId ?? null,
        scheduledAt: args.data.scheduledAt ?? null,
        createdAt: now,
        updatedAt: now,
      } as ServiceRequestRow;
      this.serviceRequests.push(row);
      // Detail selects include the location relation; the create path now
      // selects the full detail projection (perf-remediation: the former
      // post-create re-read), so the relation rides along like the read
      // paths below.
      return applySelect(
        {
          ...row,
          location: this.locations.find((l) => l.id === row.locationId),
        } as unknown as Record<string, unknown>,
        args.select,
      ) as unknown as ServiceRequestRow;
    },
    count: async (args: { where: ServiceRequestWhere }): Promise<number> =>
      this.matchServiceRequests(args.where).length,
    findMany: async (args: {
      where: ServiceRequestWhere;
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.matchServiceRequests(args.where);
      rows = [...rows].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) =>
        applySelect(
          {
            ...r,
            location: this.locations.find((l) => l.id === r.locationId),
          } as unknown as Record<string, unknown>,
          args.select,
        ),
      );
    },
    findFirst: async (args: {
      where: ServiceRequestWhere;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.matchServiceRequests(args.where)[0];
      if (row === undefined) {
        return null;
      }
      const withLocation = {
        ...row,
        location: this.locations.find((l) => l.id === row.locationId),
      };
      return applySelect(withLocation as unknown as Record<string, unknown>, args.select);
    },
    findUnique: async (args: {
      where: { id: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.serviceRequests.find((r) => r.id === args.where.id);
      if (row === undefined) {
        return null;
      }
      const withLocation = {
        ...row,
        location: this.locations.find((l) => l.id === row.locationId),
      };
      return applySelect(withLocation as unknown as Record<string, unknown>, args.select);
    },
    updateMany: async (args: {
      where: {
        id: string;
        status?: ServiceRequestStatusValue;
        technicianId?: string;
        customerId?: string;
      };
      data: Record<string, unknown>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.serviceRequests = this.serviceRequests.map((r) => {
        if (
          r.id === args.where.id &&
          (args.where.status === undefined || r.status === args.where.status) &&
          (args.where.technicianId === undefined || r.technicianId === args.where.technicianId) &&
          (args.where.customerId === undefined || r.customerId === args.where.customerId)
        ) {
          count += 1;
          return { ...r, ...args.data, updatedAt: new Date() } as ServiceRequestRow;
        }
        return r;
      });
      return { count };
    },
  };

  serviceRequestStatusHistory = {
    create: async (args: {
      data: Omit<ServiceRequestStatusHistoryRow, 'id' | 'createdAt'>;
    }): Promise<ServiceRequestStatusHistoryRow> => {
      const row: ServiceRequestStatusHistoryRow = {
        id: randomUUID(),
        createdAt: new Date(),
        ...args.data,
      };
      this.serviceRequestStatusHistoryStore.push(row);
      return row;
    },
    findMany: async (args: {
      where: { serviceRequestId: string };
      orderBy?: Record<string, string>;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.serviceRequestStatusHistoryStore.filter(
        (h) => h.serviceRequestId === args.where.serviceRequestId,
      );
      rows = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      if (args.take !== undefined) {
        rows = rows.slice(0, args.take);
      }
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
  };

  serviceRequestMedia = {
    count: async (args: { where: { serviceRequestId: string } }): Promise<number> =>
      this.serviceRequestMediaRows.filter(
        (m) => m.serviceRequestId === args.where.serviceRequestId,
      ).length,
    create: async (args: {
      data: Omit<ServiceRequestMediaRow, 'id' | 'createdAt'>;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const row: ServiceRequestMediaRow = {
        id: randomUUID(),
        createdAt: new Date(),
        ...args.data,
      };
      this.serviceRequestMediaRows.push(row);
      return applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    findMany: async (args: {
      where: { serviceRequestId: string };
      orderBy?: Array<Record<string, string>>;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.serviceRequestMediaRows.filter(
        (m) => m.serviceRequestId === args.where.serviceRequestId,
      );
      rows = [...rows].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1),
      );
      if (args.take !== undefined) {
        rows = rows.slice(0, args.take);
      }
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    findFirst: async (args: {
      where: { id: string; serviceRequestId: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row =
        this.serviceRequestMediaRows.find(
          (m) => m.id === args.where.id && m.serviceRequestId === args.where.serviceRequestId,
        ) ?? null;
      return row === null
        ? null
        : applySelect(row as unknown as Record<string, unknown>, args.select);
    },
  };

  private matchServiceRequests(where: ServiceRequestWhere): ServiceRequestRow[] {
    return this.serviceRequests.filter((r) => this.serviceRequestMatches(r, where));
  }

  merchantProfile = {
    findFirst: async (args: {
      where: { id?: string; userId?: string };
    }): Promise<MerchantProfileRow | null> => {
      return (
        this.merchantProfiles.find(
          (m) =>
            (args.where.id === undefined || m.id === args.where.id) &&
            (args.where.userId === undefined || m.userId === args.where.userId),
        ) ?? null
      );
    },
    findMany: async (args: {
      where: { id?: { in: string[] } };
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      const rows = this.merchantProfiles.filter(
        (m) => args.where.id === undefined || args.where.id.in.includes(m.id),
      );
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    count: async (args?: {
      where?: { verificationStatus?: VerificationStatusValue };
    }): Promise<number> =>
      args?.where?.verificationStatus === undefined
        ? this.merchantProfiles.length
        : this.merchantProfiles.filter(
            (m) => m.verificationStatus === args.where?.verificationStatus,
          ).length,
    create: async (args: {
      data: Omit<MerchantProfileRow, 'id' | 'createdAt' | 'updatedAt'>;
    }): Promise<MerchantProfileRow> => {
      const now = new Date();
      const row: MerchantProfileRow = {
        id: randomUUID(),
        createdAt: now,
        updatedAt: now,
        // Real Prisma applies the schema default (docs/06: pending until admin verifies).
        verificationStatus: args.data.verificationStatus ?? 'pending',
        ...args.data,
      };
      this.merchantProfiles.push(row);
      return row;
    },
    updateMany: async (args: {
      where: { id?: string; userId?: string };
      data: Partial<MerchantProfileRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.merchantProfiles = this.merchantProfiles.map((m) => {
        if (
          (args.where.id === undefined || m.id === args.where.id) &&
          (args.where.userId === undefined || m.userId === args.where.userId)
        ) {
          count += 1;
          return { ...m, ...args.data, updatedAt: new Date() };
        }
        return m;
      });
      return { count };
    },
    update: async (args: {
      where: { id: string };
      data: Partial<MerchantProfileRow>;
    }): Promise<MerchantProfileRow> => {
      const idx = this.merchantProfiles.findIndex((m) => m.id === args.where.id);
      if (idx < 0) {
        throw new Error('Merchant profile not found');
      }
      this.merchantProfiles[idx] = {
        ...this.merchantProfiles[idx],
        ...args.data,
        updatedAt: new Date(),
      };
      return this.merchantProfiles[idx];
    },
  };

  product = {
    findFirst: async (args: {
      where: { id?: string; merchantId?: string; slug?: string; status?: ProductStatusValue };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.products.find(
        (p) =>
          (args.where.id === undefined || p.id === args.where.id) &&
          (args.where.merchantId === undefined || p.merchantId === args.where.merchantId) &&
          (args.where.slug === undefined || p.slug === args.where.slug) &&
          (args.where.status === undefined || p.status === args.where.status),
      );
      return row === undefined ? null : applyProductSelect(row, args.select, this.merchantProfiles);
    },
    count: async (args: {
      where: { merchantId?: string; status?: ProductStatusValue };
    }): Promise<number> =>
      this.products.filter(
        (p) =>
          (args.where.merchantId === undefined || p.merchantId === args.where.merchantId) &&
          (args.where.status === undefined || p.status === args.where.status),
      ).length,
    findMany: async (args: {
      where: { id?: { in: string[] }; merchantId?: string; status?: ProductStatusValue };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.products.filter(
        (p) =>
          (args.where.id === undefined || args.where.id.in.includes(p.id)) &&
          (args.where.merchantId === undefined || p.merchantId === args.where.merchantId) &&
          (args.where.status === undefined || p.status === args.where.status),
      );
      rows = [...rows].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applyProductSelect(r, args.select, this.merchantProfiles));
    },
    create: async (args: {
      data: Omit<ProductRow, 'id' | 'createdAt' | 'updatedAt'>;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const now = new Date();
      const row: ProductRow = { id: randomUUID(), createdAt: now, updatedAt: now, ...args.data };
      this.products.push(row);
      return applyProductSelect(row, args.select, this.merchantProfiles);
    },
    updateMany: async (args: {
      where: { id?: string; merchantId?: string };
      data: Partial<ProductRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.products = this.products.map((p) => {
        if (
          (args.where.id === undefined || p.id === args.where.id) &&
          (args.where.merchantId === undefined || p.merchantId === args.where.merchantId)
        ) {
          count += 1;
          return { ...p, ...args.data, updatedAt: new Date() };
        }
        return p;
      });
      return { count };
    },
    deleteMany: async (args: {
      where: { id?: string; merchantId?: string };
    }): Promise<{ count: number }> => {
      const before = this.products.length;
      this.products = this.products.filter(
        (p) =>
          !(
            (args.where.id === undefined || p.id === args.where.id) &&
            (args.where.merchantId === undefined || p.merchantId === args.where.merchantId)
          ),
      );
      return { count: before - this.products.length };
    },
  };

  conversation = {
    findFirst: async (args: {
      where: {
        id?: string;
        serviceRequestId?: string;
        productId?: string;
        initiatorUserId?: string;
      };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.conversations.find(
        (c) =>
          (args.where.id === undefined || c.id === args.where.id) &&
          (args.where.serviceRequestId === undefined ||
            c.serviceRequestId === args.where.serviceRequestId) &&
          (args.where.productId === undefined || c.productId === args.where.productId) &&
          (args.where.initiatorUserId === undefined ||
            c.initiatorUserId === args.where.initiatorUserId),
      );
      return row === undefined
        ? null
        : applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    findMany: async (args: {
      where?: { id?: { in: string[] } };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.conversations.filter(
        (c) => args.where?.id === undefined || args.where.id.in.includes(c.id),
      );
      rows = [...rows].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    count: async (args: { where?: { id?: { in: string[] } } }): Promise<number> =>
      this.conversations.filter(
        (c) => args.where?.id === undefined || args.where.id.in.includes(c.id),
      ).length,
    findUniqueOrThrow: async (args: {
      where: { id: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const row = this.conversations.find((c) => c.id === args.where.id);
      if (row === undefined) {
        throw new Error('Conversation not found');
      }
      return applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    create: async (args: {
      data: { serviceRequestId?: string; productId?: string; initiatorUserId?: string };
    }): Promise<ConversationRow> => {
      const now = new Date();
      const row: ConversationRow = {
        id: randomUUID(),
        serviceRequestId: args.data.serviceRequestId ?? null,
        productId: args.data.productId ?? null,
        initiatorUserId: args.data.initiatorUserId ?? null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.conversations.push(row);
      return row;
    },
    updateMany: async (args: {
      where: { id?: string };
      data: { updatedAt?: Date };
    }): Promise<{ count: number }> => {
      let count = 0;
      this.conversations = this.conversations.map((c) => {
        if (args.where.id === undefined || c.id === args.where.id) {
          count += 1;
          return { ...c, updatedAt: args.data.updatedAt ?? c.updatedAt };
        }
        return c;
      });
      return { count };
    },
  };

  conversationParticipant = {
    create: async (args: {
      data: Omit<ConversationParticipantRow, 'id' | 'joinedAt'>;
    }): Promise<ConversationParticipantRow> => {
      const row: ConversationParticipantRow = {
        id: randomUUID(),
        joinedAt: new Date(),
        ...args.data,
      };
      this.conversationParticipants.push(row);
      return row;
    },
    findFirst: async (args: {
      where: { conversationId?: string; userId?: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.conversationParticipants.find(
        (p) =>
          (args.where.conversationId === undefined ||
            p.conversationId === args.where.conversationId) &&
          (args.where.userId === undefined || p.userId === args.where.userId),
      );
      return row === undefined
        ? null
        : applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    findMany: async (args: {
      where: { userId?: string; conversationId?: string | { in: string[] } };
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      const rows = this.conversationParticipants.filter(
        (p) =>
          (args.where.userId === undefined || p.userId === args.where.userId) &&
          (args.where.conversationId === undefined ||
            (typeof args.where.conversationId === 'string'
              ? p.conversationId === args.where.conversationId
              : args.where.conversationId.in.includes(p.conversationId))),
      );
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
  };

  message = {
    count: async (args: {
      where: { conversationId: string; readAt?: null; senderUserId?: { not: string } };
    }): Promise<number> =>
      this.messageRows.filter(
        (m) =>
          m.conversationId === args.where.conversationId &&
          (args.where.readAt === undefined || m.readAt === null) &&
          (args.where.senderUserId === undefined || m.senderUserId !== args.where.senderUserId.not),
      ).length,
    groupBy: async (args: {
      by: string[];
      where?: { conversationId?: string | { in: string[] }; readAt?: null; senderUserId?: { not: string } };
      _count?: { _all: boolean };
      _max?: { createdAt: boolean };
    }): Promise<
      Array<{
        conversationId: string;
        _count?: { _all: number };
        _max?: { createdAt: Date | null };
      }>
    > => {
      const rows = this.messageRows.filter(
        (m) =>
          (args.where?.conversationId === undefined ||
            (typeof args.where.conversationId === 'string'
              ? m.conversationId === args.where.conversationId
              : args.where.conversationId.in.includes(m.conversationId))) &&
          (args.where?.readAt === undefined || m.readAt === null) &&
          (args.where?.senderUserId === undefined ||
            m.senderUserId !== args.where.senderUserId.not),
      );
      const grouped = new Map<string, MessageRow[]>();
      for (const row of rows) {
        const list = grouped.get(row.conversationId);
        if (list === undefined) {
          grouped.set(row.conversationId, [row]);
        } else {
          list.push(row);
        }
      }
      return [...grouped.entries()].map(([conversationId, list]) => ({
        conversationId,
        ...(args._count !== undefined ? { _count: { _all: list.length } } : {}),
        ...(args._max !== undefined
          ? {
              _max: {
                createdAt: list.reduce<Date | null>(
                  (max, m) => (max === null || m.createdAt > max ? m.createdAt : max),
                  null,
                ),
              },
            }
          : {}),
      }));
    },
    findMany: async (args: {
      where: {
        conversationId?: string | { in: string[] };
        OR?: Array<{ conversationId: string; createdAt: Date }>;
      };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      const conversationMatch = (conversationId: string): boolean =>
        args.where.conversationId === undefined ||
        (typeof args.where.conversationId === 'string'
          ? conversationId === args.where.conversationId
          : args.where.conversationId.in.includes(conversationId));
      const orMatch = (m: MessageRow): boolean =>
        args.where.OR === undefined ||
        args.where.OR.some(
          (pair) =>
            pair.conversationId === m.conversationId &&
            pair.createdAt.getTime() === m.createdAt.getTime(),
        );
      let rows = this.messageRows.filter(
        (m) => conversationMatch(m.conversationId) && orMatch(m),
      );
      rows = [...rows].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    findFirst: async (args: {
      where: { conversationId: string };
      orderBy?: Array<Record<string, string>>;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const rows = this.messageRows
        .filter((m) => m.conversationId === args.where.conversationId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
      return rows[0] === undefined
        ? null
        : applySelect(rows[0] as unknown as Record<string, unknown>, args.select);
    },
    create: async (args: {
      data: Omit<MessageRow, 'id' | 'createdAt' | 'readAt'> & { readAt?: Date | null };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const row: MessageRow = {
        id: randomUUID(),
        readAt: null,
        createdAt: new Date(),
        ...args.data,
      };
      this.messageRows.push(row);
      return applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    updateMany: async (args: {
      where: { conversationId: string; readAt?: null; senderUserId?: { not: string } };
      data: { readAt?: Date };
    }): Promise<{ count: number }> => {
      let count = 0;
      this.messageRows = this.messageRows.map((m) => {
        if (
          m.conversationId === args.where.conversationId &&
          (args.where.readAt === undefined || m.readAt === null) &&
          (args.where.senderUserId === undefined || m.senderUserId !== args.where.senderUserId.not)
        ) {
          count += 1;
          return { ...m, readAt: args.data.readAt ?? m.readAt };
        }
        return m;
      });
      return { count };
    },
  };

  review = {
    findFirst: async (args: {
      where: { serviceRequestId?: string; id?: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.reviewRows.find(
        (r) =>
          (args.where.serviceRequestId === undefined ||
            r.serviceRequestId === args.where.serviceRequestId) &&
          (args.where.id === undefined || r.id === args.where.id),
      );
      return row === undefined ? null : applySelect(this.attachReviewTags(row), args.select);
    },
    findFirstOrThrow: async (args: {
      where: { id: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const row = this.reviewRows.find((r) => r.id === args.where.id);
      if (row === undefined) {
        throw new Error('Review not found');
      }
      return applySelect(this.attachReviewTags(row), args.select);
    },
    findMany: async (args: {
      where: { technicianId?: string };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.reviewRows.filter(
        (r) => args.where.technicianId === undefined || r.technicianId === args.where.technicianId,
      );
      rows = [...rows].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(this.attachReviewTags(r), args.select));
    },
    count: async (args: { where: { technicianId?: string } }): Promise<number> =>
      this.reviewRows.filter(
        (r) => args.where.technicianId === undefined || r.technicianId === args.where.technicianId,
      ).length,
    create: async (args: {
      data: Omit<ReviewRow, 'id' | 'createdAt' | 'updatedAt'>;
    }): Promise<{ id: string }> => {
      const now = new Date();
      const row: ReviewRow = {
        id: randomUUID(),
        problemResolved: null,
        createdAt: now,
        updatedAt: now,
        ...args.data,
      };
      this.reviewRows.push(row);
      return { id: row.id };
    },
    delete: async (args: { where: { id: string } }): Promise<{ id: string }> => {
      const idx = this.reviewRows.findIndex((r) => r.id === args.where.id);
      if (idx < 0) {
        throw new Error('Review not found');
      }
      const [removed] = this.reviewRows.splice(idx, 1);
      return { id: (removed as ReviewRow).id };
    },
    aggregate: async (args: {
      where: { technicianId?: string };
      _avg?: { rating?: boolean };
      _count?: boolean | { _all?: boolean };
    }): Promise<{ _avg: { rating: number | null }; _count: number }> => {
      const rows = this.reviewRows.filter(
        (r) => args.where.technicianId === undefined || r.technicianId === args.where.technicianId,
      );
      const avg = rows.length === 0 ? null : rows.reduce((s, r) => s + r.rating, 0) / rows.length;
      return { _avg: { rating: args._avg?.rating === true ? avg : null }, _count: rows.length };
    },
  };

  private attachReviewTags(row: ReviewRow): Record<string, unknown> {
    const tagIds = this.reviewTagAssignmentRows
      .filter((a) => a.reviewId === row.id)
      .map((a) => a.tagId);
    return {
      ...row,
      tagAssignments: tagIds.flatMap((tagId) => {
        const tag = this.reviewTagRows.find((t) => t.id === tagId);
        return tag === undefined ? [] : [{ tag: { labelAr: tag.labelAr } }];
      }),
    };
  }

  reviewTag = {
    findMany: async (args: {
      where: { id?: { in: string[] }; isActive?: boolean };
      select?: Record<string, unknown>;
      orderBy?: Array<Record<string, string>>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.reviewTagRows.filter(
        (t) =>
          (args.where.id === undefined || args.where.id.in.includes(t.id)) &&
          (args.where.isActive === undefined || t.isActive === args.where.isActive),
      );
      const orderBy = args.orderBy ?? [];
      rows = [...rows].sort((a, b) => {
        for (const key of orderBy) {
          const field = Object.keys(key)[0] as keyof typeof a;
          const dir = key[field as string];
          const av = String(a[field]);
          const bv = String(b[field]);
          if (av !== bv) return (av < bv ? -1 : 1) * (dir === 'desc' ? -1 : 1);
        }
        return 0;
      });
      return rows.map((t) => applySelect(t as unknown as Record<string, unknown>, args.select));
    },
  };

  reviewTagAssignment = {
    create: async (args: {
      data: { reviewId: string; tagId: string };
    }): Promise<{ reviewId: string; tagId: string }> => {
      this.reviewTagAssignmentRows.push(args.data);
      return args.data;
    },
  };

  notification = {
    count: async (args: { where: { userId?: string; readAt?: null } }): Promise<number> =>
      this.notificationRows.filter(
        (n) =>
          (args.where.userId === undefined || n.userId === args.where.userId) &&
          (args.where.readAt === undefined || n.readAt === null),
      ).length,
    findMany: async (args: {
      where: { userId?: string };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.notificationRows.filter(
        (n) => args.where.userId === undefined || n.userId === args.where.userId,
      );
      rows = [...rows].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    findFirst: async (args: {
      where: { id?: string; userId?: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.notificationRows.find(
        (n) =>
          (args.where.id === undefined || n.id === args.where.id) &&
          (args.where.userId === undefined || n.userId === args.where.userId),
      );
      return row === undefined
        ? null
        : applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    updateMany: async (args: {
      where: { id?: string; userId?: string; readAt?: null };
      data: { readAt?: Date | null };
    }): Promise<{ count: number }> => {
      let count = 0;
      this.notificationRows = this.notificationRows.map((n) => {
        if (
          (args.where.id === undefined || n.id === args.where.id) &&
          (args.where.userId === undefined || n.userId === args.where.userId) &&
          (args.where.readAt === undefined || n.readAt === null)
        ) {
          count += 1;
          return { ...n, ...args.data };
        }
        return n;
      });
      return { count };
    },
    create: async (args: {
      data: { userId: string; type: string; titleAr: string; bodyAr: string; dataJson?: unknown };
    }): Promise<{ id: string }> => {
      const row: NotificationRow = {
        id: randomUUID(),
        userId: args.data.userId,
        type: args.data.type,
        titleAr: args.data.titleAr,
        bodyAr: args.data.bodyAr,
        dataJson: (args.data.dataJson as Record<string, unknown> | undefined) ?? null,
        readAt: null,
        createdAt: new Date(),
      };
      this.notificationRows.push(row);
      return { id: row.id };
    },
  };

  notificationPreference = {
    findUnique: async (args: { where: { userId: string } }): Promise<NotificationPreferenceRow | null> =>
      this.notificationPreferenceRows.find((p) => p.userId === args.where.userId) ?? null,
    upsert: async (args: {
      where: { userId: string };
      create: { userId: string; requestStatus: boolean; subscription: boolean };
      update: { requestStatus: boolean; subscription: boolean };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const existing = this.notificationPreferenceRows.find((p) => p.userId === args.where.userId);
      if (existing !== undefined) {
        existing.requestStatus = args.update.requestStatus;
        existing.subscription = args.update.subscription;
        existing.updatedAt = new Date();
        return applySelect(existing as unknown as Record<string, unknown>, args.select);
      }
      const row: NotificationPreferenceRow = {
        userId: args.create.userId,
        requestStatus: args.create.requestStatus,
        subscription: args.create.subscription,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.notificationPreferenceRows.push(row);
      return applySelect(row as unknown as Record<string, unknown>, args.select);
    },
  };

  subscriptionPlan = {
    count: async (args?: { where?: { role?: string; isActive?: boolean } }): Promise<number> =>
      this.subscriptionPlans.filter(
        (p) =>
          (args?.where?.role === undefined || p.role === args.where.role) &&
          (args?.where?.isActive === undefined || p.isActive === args.where.isActive),
      ).length,
    findMany: async (args: {
      where?: { role?: string; isActive?: boolean };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.subscriptionPlans.filter(
        (p) =>
          (args.where?.role === undefined || p.role === args.where.role) &&
          (args.where?.isActive === undefined || p.isActive === args.where.isActive),
      );
      rows = [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => this.applyPlanSelect(r, args.select));
    },
    findFirst: async (args: {
      where: { id?: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.subscriptionPlans.find((p) => p.id === args.where.id) ?? null;
      return row === null ? null : this.applyPlanSelect(row, args.select);
    },
    update: async (args: {
      where: { id: string };
      data: Partial<SubscriptionPlanRow>;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const idx = this.subscriptionPlans.findIndex((p) => p.id === args.where.id);
      if (idx === -1) {
        // Prisma would throw P2025; the caller guards with findFirst first.
        throw new Error('P2025: record to update not found');
      }
      this.subscriptionPlans[idx] = {
        ...this.subscriptionPlans[idx],
        ...args.data,
      };
      return this.applyPlanSelect(this.subscriptionPlans[idx], args.select);
    },
  };

  /** Attaches the plan_entitlements relation when the select asks for it. */
  private applyPlanSelect(
    row: SubscriptionPlanRow,
    select: Record<string, unknown> | undefined,
  ): Record<string, unknown> {
    const picked = applySelect(row as unknown as Record<string, unknown>, select);
    if (select !== undefined && select['entitlements'] !== undefined) {
      picked['entitlements'] = this.planEntitlementRows
        .filter((l) => l.planId === row.id)
        .map((l) => {
          const ent = this.entitlements.find((e) => e.id === l.entitlementId);
          return {
            limitValue: l.limitValue,
            entitlement: ent ?? { id: l.entitlementId, code: '', nameAr: '', featureGroup: '' },
          };
        });
    }
    return picked;
  }

  /** plan_entitlements join (admin plan-management endpoints). */
  planEntitlement = {
    findFirst: async (args: {
      where: { planId?: string; entitlementId?: string };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const link = this.planEntitlementRows.find(
        (l) =>
          (args.where.planId === undefined || l.planId === args.where.planId) &&
          (args.where.entitlementId === undefined ||
            l.entitlementId === args.where.entitlementId),
      );
      if (link === undefined) {
        return null;
      }
      const ent = this.entitlements.find((e) => e.id === link.entitlementId);
      return applySelect(
        {
          ...link,
          entitlement: ent ?? { id: link.entitlementId, code: '', nameAr: '', featureGroup: '' },
        } as unknown as Record<string, unknown>,
        args.select,
      );
    },
    findMany: async (args: {
      where?: { planId?: string };
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      const rows = this.planEntitlementRows
        .filter((l) => args.where?.planId === undefined || l.planId === args.where.planId)
        .map((l) => {
          const ent = this.entitlements.find((e) => e.id === l.entitlementId);
          return {
            limitValue: l.limitValue,
            entitlement:
              ent ??
              { id: l.entitlementId, code: '', nameAr: '', featureGroup: '', isActive: false },
          };
        });
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    create: async (args: {
      data: { planId: string; entitlementId: string; limitValue?: number | null };
      select?: Record<string, unknown>;
    }): Promise<{ limitValue: number | null }> => {
      const row: PlanEntitlementRow = {
        planId: args.data.planId,
        entitlementId: args.data.entitlementId,
        limitValue: args.data.limitValue ?? null,
      };
      this.planEntitlementRows.push(row);
      return { limitValue: row.limitValue };
    },
    deleteMany: async (args: {
      where: { planId?: string; entitlementId?: string };
    }): Promise<{ count: number }> => {
      const before = this.planEntitlementRows.length;
      this.planEntitlementRows = this.planEntitlementRows.filter(
        (l) =>
          !(
            (args.where.planId === undefined || l.planId === args.where.planId) &&
            (args.where.entitlementId === undefined ||
              l.entitlementId === args.where.entitlementId)
          ),
      );
      return { count: before - this.planEntitlementRows.length };
    },
  };

  subscription = {
    findFirst: async (args: {
      where: {
        id?: string;
        userId?: string;
        status?: string | { in: string[]; not?: string };
        currentPeriodEnd?: { gt?: Date };
        plan?: { isActive?: boolean; role?: string };
      };
      orderBy?: Array<Record<string, string>>;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const planFilter = args.where.plan;
      const sorted = [...this.matchSubscriptions(args.where)].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );
      const row = sorted[0];
      if (row === undefined) {
        return null;
      }
      // Attach the plan relation (getCurrent selects plan fields).
      const planRow = this.subscriptionPlans.find((p) => p.id === row.planId);
      if (planRow === undefined) {
        return null;
      }
      const planSelect = (planFilter as { select?: Record<string, unknown> } | undefined)?.select;
      const withPlan = {
        ...row,
        plan: applySelect(planRow as unknown as Record<string, unknown>, planSelect),
      };
      return applySelect(withPlan as unknown as Record<string, unknown>, args.select);
    },
    create: async (args: {
      data: Omit<
        SubscriptionRow,
        'id' | 'createdAt' | 'updatedAt' | 'cancelledAt' | 'providerReference'
      > & { providerReference?: string | null };
      select?: Record<string, unknown>;
    }): Promise<{ id: string }> => {
      const now = new Date();
      const row: SubscriptionRow = {
        id: randomUUID(),
        cancelledAt: null,
        providerReference: null,
        ...args.data,
        createdAt: now,
        updatedAt: now,
      } as SubscriptionRow;
      this.subscriptions.push(row);
      return { id: row.id };
    },
    updateMany: async (args: {
      where: {
        id?: string;
        userId?: string;
        status?: string;
        renewalEnabled?: boolean;
        currentPeriodEnd?: { lte?: Date };
      };
      data: Record<string, unknown>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.subscriptions = this.subscriptions.map((s) => {
        if (
          (args.where.id === undefined || s.id === args.where.id) &&
          (args.where.userId === undefined || s.userId === args.where.userId) &&
          (args.where.status === undefined || s.status === args.where.status) &&
          (args.where.renewalEnabled === undefined ||
            s.renewalEnabled === args.where.renewalEnabled) &&
          (args.where.currentPeriodEnd?.lte === undefined ||
            s.currentPeriodEnd <= args.where.currentPeriodEnd.lte)
        ) {
          count += 1;
          return { ...s, ...args.data, updatedAt: new Date() } as SubscriptionRow;
        }
        return s;
      });
      return { count };
    },
    count: async (args?: { where?: { status?: string } }): Promise<number> =>
      args?.where?.status === undefined
        ? this.subscriptions.length
        : this.subscriptions.filter((s) => s.status === args.where?.status).length,
    findMany: async (args: {
      where?: { status?: string };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.subscriptions.filter(
        (s) => args.where?.status === undefined || s.status === args.where.status,
      );
      rows = [...rows].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => {
        const user = this.users.find((u) => u.id === r.userId) ?? null;
        const plan = this.subscriptionPlans.find((p) => p.id === r.planId) ?? null;
        const withRelations = { ...r, user, plan };
        return applySelect(withRelations as unknown as Record<string, unknown>, args.select);
      });
    },
  };

  private matchSubscriptions(where: {
    id?: string;
    userId?: string;
    status?: string | { in: string[]; not?: string };
    currentPeriodEnd?: { gt?: Date; lte?: Date };
    plan?: { isActive?: boolean; role?: string };
  }): SubscriptionRow[] {
    return this.subscriptions.filter((s) => {
      if (where.id !== undefined && s.id !== where.id) return false;
      if (where.userId !== undefined && s.userId !== where.userId) return false;
      if (where.status !== undefined) {
        if (typeof where.status === 'string') {
          if (s.status !== where.status) return false;
        } else {
          if (where.status.in !== undefined && !where.status.in.includes(s.status)) return false;
          if (where.status.not !== undefined && s.status === where.status.not) return false;
        }
      }
      if (
        where.currentPeriodEnd?.gt !== undefined &&
        s.currentPeriodEnd <= where.currentPeriodEnd.gt
      ) {
        return false;
      }
      if (
        where.currentPeriodEnd?.lte !== undefined &&
        s.currentPeriodEnd > where.currentPeriodEnd.lte
      ) {
        return false;
      }
      if (where.plan !== undefined) {
        const plan = this.subscriptionPlans.find((p) => p.id === s.planId);
        if (plan === undefined) return false;
        if (where.plan.isActive !== undefined && plan.isActive !== where.plan.isActive)
          return false;
        if (where.plan.role !== undefined && plan.role !== where.plan.role) return false;
      }
      return true;
    });
  }

  paymentMethodConfig = {
    findFirst: async (args: {
      where: { method?: PaymentMethodValue; isEnabled?: boolean };
    }): Promise<PaymentMethodConfigRow | null> => {
      return (
        this.paymentMethodConfigs.find(
          (c) =>
            (args.where.method === undefined || c.method === args.where.method) &&
            (args.where.isEnabled === undefined || c.isEnabled === args.where.isEnabled),
        ) ?? null
      );
    },
    findMany: async (args: {
      where?: { isEnabled?: boolean };
      orderBy?: Array<Record<string, string>>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.paymentMethodConfigs.filter(
        (c) => args.where?.isEnabled === undefined || c.isEnabled === args.where.isEnabled,
      );
      rows = [...rows].sort((a, b) => a.method.localeCompare(b.method));
      return rows.map((r) => r as unknown as Record<string, unknown>);
    },
    create: async (args: {
      data: Omit<PaymentMethodConfigRow, 'id' | 'createdAt' | 'updatedAt'>;
    }): Promise<PaymentMethodConfigRow> => {
      const now = new Date();
      const row: PaymentMethodConfigRow = {
        id: randomUUID(),
        createdAt: now,
        updatedAt: now,
        ...args.data,
      };
      this.paymentMethodConfigs.push(row);
      return row;
    },
    update: async (args: {
      where: { id: string };
      data: Partial<PaymentMethodConfigRow>;
    }): Promise<PaymentMethodConfigRow> => {
      const idx = this.paymentMethodConfigs.findIndex((c) => c.id === args.where.id);
      this.paymentMethodConfigs[idx] = {
        ...this.paymentMethodConfigs[idx],
        ...args.data,
        updatedAt: new Date(),
      };
      return this.paymentMethodConfigs[idx];
    },
  };

  paymentSubmission = {
    count: async (args: {
      where: { userId?: string; status?: PaymentSubmissionStatusValue };
    }): Promise<number> =>
      this.paymentSubmissionRows.filter(
        (s) =>
          (args.where.userId === undefined || s.userId === args.where.userId) &&
          (args.where.status === undefined || s.status === args.where.status),
      ).length,
    findMany: async (args: {
      where: { userId?: string; status?: PaymentSubmissionStatusValue };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.paymentSubmissionRows.filter(
        (s) =>
          (args.where.userId === undefined || s.userId === args.where.userId) &&
          (args.where.status === undefined || s.status === args.where.status),
      );
      rows = [...rows].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1),
      );
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
    findFirst: async (args: {
      where: {
        id?: string;
        userId?: string;
        status?: PaymentSubmissionStatusValue;
        planId?: string;
      };
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown> | null> => {
      const row = this.paymentSubmissionRows.find(
        (s) =>
          (args.where.id === undefined || s.id === args.where.id) &&
          (args.where.userId === undefined || s.userId === args.where.userId) &&
          (args.where.planId === undefined || s.planId === args.where.planId) &&
          (args.where.status === undefined || s.status === args.where.status),
      );
      if (row === undefined) {
        return null;
      }
      // Attach plan/user relations (services read submission.plan.isActive).
      const plan = this.subscriptionPlans.find((p) => p.id === row.planId);
      const user = this.users.find((u) => u.id === row.userId);
      const withRelations = {
        ...row,
        ...(plan !== undefined
          ? {
              plan: applySelect(
                plan as unknown as Record<string, unknown>,
                (args.select as { plan?: { select?: Record<string, unknown> } } | undefined)?.plan
                  ?.select,
              ),
            }
          : {}),
        ...(user !== undefined ? { user: { role: user.role } } : {}),
      };
      return applySelect(withRelations as unknown as Record<string, unknown>, args.select);
    },
    create: async (args: {
      data: Omit<
        PaymentSubmissionRow,
        'id' | 'createdAt' | 'updatedAt' | 'subscriptionId' | 'reviewedByAdminId' | 'reviewedAt'
      >;
      select?: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const now = new Date();
      const plan = this.subscriptionPlans.find((p) => p.id === args.data.planId);
      const row: PaymentSubmissionRow = {
        id: randomUUID(),
        subscriptionId: null,
        reviewedByAdminId: null,
        reviewedAt: null,
        ...args.data,
        amount: args.data.amount ?? plan?.price ?? 0,
        currency: args.data.currency ?? plan?.currency ?? 'EGP',
        // Real Prisma round-trips nullable columns as null (never undefined).
        proofStorageKey: args.data.proofStorageKey ?? null,
        createdAt: now,
        updatedAt: now,
      } as PaymentSubmissionRow;
      this.paymentSubmissionRows.push(row);
      return applySelect(row as unknown as Record<string, unknown>, args.select);
    },
    updateMany: async (args: {
      where: { id?: string; status?: PaymentSubmissionStatusValue };
      data: Record<string, unknown>;
    }): Promise<{ count: number }> => {
      let count = 0;
      this.paymentSubmissionRows = this.paymentSubmissionRows.map((s) => {
        if (
          (args.where.id === undefined || s.id === args.where.id) &&
          (args.where.status === undefined || s.status === args.where.status)
        ) {
          count += 1;
          return { ...s, ...args.data, updatedAt: new Date() } as PaymentSubmissionRow;
        }
        return s;
      });
      return { count };
    },
    update: async (args: {
      where: { id: string };
      data: Record<string, unknown>;
    }): Promise<PaymentSubmissionRow> => {
      const idx = this.paymentSubmissionRows.findIndex((s) => s.id === args.where.id);
      this.paymentSubmissionRows[idx] = {
        ...this.paymentSubmissionRows[idx],
        ...args.data,
        updatedAt: new Date(),
      } as PaymentSubmissionRow;
      return this.paymentSubmissionRows[idx];
    },
  };

  entitlement = {
    findFirst: async (args: {
      where: { id?: string };
    }): Promise<{ id: string; code: string; isActive: boolean } | null> => {
      return this.entitlements.find((e) => e.id === args.where.id) ?? null;
    },
  };

  entitlementGrant = {
    findMany: async (args: {
      where: { userId?: string; entitlement?: { isActive?: boolean } };
      select?: Record<string, unknown>;
    }): Promise<Array<{ entitlement: { code: string } }>> => {
      return this.entitlementGrantRows
        .filter((g) => {
          if (args.where.userId !== undefined && g.userId !== args.where.userId) return false;
          if (args.where.entitlement?.isActive === true) {
            const ent = this.entitlements.find((e) => e.id === g.entitlementId);
            if (ent === undefined || !ent.isActive) return false;
          }
          return true;
        })
        .map((g) => {
          const ent = this.entitlements.find((e) => e.id === g.entitlementId);
          return { entitlement: { code: ent?.code ?? '' } };
        });
    },
    findFirst: async (args: {
      where: { userId?: string; entitlementId?: string };
    }): Promise<{ id: string } | null> => {
      return (
        this.entitlementGrantRows.find(
          (g) =>
            (args.where.userId === undefined || g.userId === args.where.userId) &&
            (args.where.entitlementId === undefined ||
              g.entitlementId === args.where.entitlementId),
        ) ?? null
      );
    },
    create: async (args: {
      data: Omit<EntitlementGrantRow, 'id' | 'createdAt'>;
    }): Promise<{ id: string }> => {
      const row: EntitlementGrantRow = { id: randomUUID(), createdAt: new Date(), ...args.data };
      this.entitlementGrantRows.push(row);
      return { id: row.id };
    },
  };

  auditLog = {
    create: async (args: {
      data: Omit<AuditLogRow, 'id' | 'createdAt'>;
    }): Promise<{ id: string }> => {
      const row: AuditLogRow = { id: randomUUID(), createdAt: new Date(), ...args.data };
      this.auditLogRows.push(row);
      return { id: row.id };
    },
    count: async (args?: { where?: { entityType?: string } }): Promise<number> =>
      args?.where?.entityType === undefined
        ? this.auditLogRows.length
        : this.auditLogRows.filter((r) => r.entityType === args.where?.entityType).length,
    findMany: async (args: {
      where?: { entityType?: string };
      orderBy?: Array<Record<string, string>>;
      skip?: number;
      take?: number;
      select?: Record<string, unknown>;
    }): Promise<Array<Record<string, unknown>>> => {
      let rows = this.auditLogRows.filter(
        (r) => args.where?.entityType === undefined || r.entityType === args.where.entityType,
      );
      rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      return rows.map((r) => applySelect(r as unknown as Record<string, unknown>, args.select));
    },
  };

  private serviceRequestMatches(row: ServiceRequestRow, where: ServiceRequestWhere): boolean {
    if (!matchesUuidFilter(row.id, where.id)) return false;
    if (where.customerId !== undefined && row.customerId !== where.customerId) return false;
    if (where.technicianId !== undefined && row.technicianId !== where.technicianId) return false;
    // Relation filter (perf-remediation read scoping): `technician: { userId }`
    // is equivalent to the previous `technicianId: <profile resolved by
    // user_id>` scope — technician_profiles.user_id is UNIQUE and
    // service_requests.technician_id references that profile id. An account
    // without a technician profile matches nothing.
    if (where.technician !== undefined) {
      const profile = this.technicianProfiles.find(
        (t) => t.userId === where.technician?.userId,
      );
      if (profile === undefined || row.technicianId !== profile.id) return false;
    }
    if (where.status !== undefined) {
      if (typeof where.status === 'string') {
        if (row.status !== where.status) return false;
      } else if (where.status.not !== undefined && row.status === where.status.not) {
        return false;
      }
    }
    if (
      where.OR !== undefined &&
      !where.OR.some((branch) => this.serviceRequestMatches(row, branch))
    ) {
      return false;
    }
    return true;
  }

  private matchFaults(where: FaultWhere): FaultRow[] {
    return this.faults.filter((f) => {
      if (where.publishStatus !== undefined && f.publishStatus !== where.publishStatus)
        return false;
      if (
        where.applianceCategoryId !== undefined &&
        f.applianceCategoryId !== where.applianceCategoryId
      )
        return false;
      return includesTextFilter(f as unknown as Record<string, unknown>, where.OR);
    });
  }

  private matchServices(where: ServiceWhere): ServiceRow[] {
    return this.services.filter((s) => {
      if (where.isActive !== undefined && s.isActive !== where.isActive) return false;
      if (
        where.applianceCategoryId !== undefined &&
        s.applianceCategoryId !== where.applianceCategoryId
      )
        return false;
      return includesTextFilter(s as unknown as Record<string, unknown>, where.OR);
    });
  }

  private technicianServiceMatches(
    ts: TechnicianServiceRow,
    filters: Array<Record<string, unknown>>,
  ): boolean {
    return filters.every((filter) => {
      if ('isActive' in filter && ts.isActive !== filter['isActive']) return false;
      if ('serviceId' in filter && ts.serviceId !== filter['serviceId']) return false;
      const service = filter['service'] as
        | { applianceCategoryId?: string; faultLinks?: { some: { faultId: string } } }
        | undefined;
      if (service !== undefined) {
        const row = this.services.find((s) => s.id === ts.serviceId);
        if (row === undefined) return false;
        if (
          service.applianceCategoryId !== undefined &&
          row.applianceCategoryId !== service.applianceCategoryId
        ) {
          return false;
        }
        if (service.faultLinks !== undefined) {
          // fault -> fault_service_links -> service: a link exists between
          // the fault and the service this technician offers.
          const linked = this.faultServiceLinks.some(
            (l) => l.serviceId === ts.serviceId && l.faultId === service.faultLinks.some.faultId,
          );
          if (!linked) return false;
        }
      }
      return true;
    });
  }

  private matchTechnicians(where: TechnicianWhere): TechnicianProfileRow[] {
    return this.technicianProfiles.filter((t) => {
      if (!matchesUuidFilter(t.id, where.id)) return false;
      if (!matchesUuidFilter(t.userId, where.userId)) return false;
      if (
        where.verificationStatus !== undefined &&
        t.verificationStatus !== where.verificationStatus
      ) {
        return false;
      }
      if (
        where.availabilityStatus !== undefined &&
        t.availabilityStatus !== where.availabilityStatus
      ) {
        return false;
      }
      if (where.ratingAverage?.gte !== undefined) {
        const gte = where.ratingAverage.gte;
        if (t.ratingAverage === null || t.ratingAverage < gte) return false;
      }
      if (!includesTextFilter(t as unknown as Record<string, unknown>, where.OR)) return false;
      if (where.serviceAreas?.some?.labelAr?.contains !== undefined) {
        // Label-containment semantics mirror the real query (WP-Discovery):
        // the selected district matches technician labels containing it.
        const needle = String(where.serviceAreas.some.labelAr.contains).toLowerCase();
        const labels = this.areaRows
          .filter((a) => a.technicianId === t.id)
          .map((a) => a.labelAr.toLowerCase());
        if (!labels.some((label) => label.includes(needle))) return false;
      }
      if (where.services !== undefined) {
        const own = this.technicianServices.filter((ts) => ts.technicianId === t.id);
        if (!own.some((ts) => this.technicianServiceMatches(ts, where.services.some.AND)))
          return false;
      }
      return true;
    });
  }

  private attachTechnicianServices(
    row: TechnicianProfileRow,
    activeOnly: boolean | undefined,
  ): TechnicianWithServices {
    const links = this.technicianServices.filter(
      (ts) =>
        ts.technicianId === row.id && (activeOnly === undefined || ts.isActive === activeOnly),
    );
    return {
      ...row,
      // The real select also joins serviceAreas; the fake resolves them
      // from the area rows (WP-01: getProfile must not crash on
      // lazily-created profiles with zero areas).
      serviceAreas: this.areaRows
        .filter((a) => a.technicianId === row.id)
        .map((a) => ({ labelAr: a.labelAr, latitude: a.latitude, longitude: a.longitude })),
      services: links.flatMap((ts) => {
        const service = this.services.find((s) => s.id === ts.serviceId);
        return service === undefined
          ? []
          : [
              {
                service: {
                  id: service.id,
                  applianceCategoryId: service.applianceCategoryId,
                  nameAr: service.nameAr,
                  slug: service.slug,
                  descriptionAr: service.descriptionAr,
                },
              },
            ];
      }),
    };
  }
}

interface FaultServiceLinkRow {
  faultId: string;
  serviceId: string;
}

interface FaultWhere {
  publishStatus?: PublishStatus;
  applianceCategoryId?: string;
  id?: string;
  OR?: Array<Record<string, { contains?: string; mode?: string }>>;
}

/**
 * Where-shape accepted by the fake `serviceRequest` reader methods.
 * Mirrors the production query surface: scalar scopes, the `{ not }`
 * status negation, the `technician: { userId }` relation filter
 * (perf-remediation single-roundtrip technician scoping), and OR branches.
 */
type ServiceRequestWhere = {
  id?: string | { in: string[] };
  customerId?: string;
  technicianId?: string;
  status?: ServiceRequestStatusValue | { not?: ServiceRequestStatusValue };
  technician?: { userId: string };
  OR?: Array<ServiceRequestWhere>;
};

interface ServiceWhere {
  isActive?: boolean;
  applianceCategoryId?: string;
  OR?: Array<Record<string, { contains?: string; mode?: string }>>;
}

interface TechnicianWhere {
  id?: string | { in: string[] };
  userId?: string | { in: string[] };
  verificationStatus?: VerificationStatusValue;
  availabilityStatus?: AvailabilityStatusValue;
  ratingAverage?: { gte?: number };
  OR?: Array<Record<string, { contains?: string; mode?: string }>>;
  serviceAreas?: { some?: { labelAr?: { contains?: string; mode?: string } } };
  services?: { some: { AND: Array<Record<string, unknown>> } };
}

/**
 * A scalar or `{ in: [...] }` filter on a uuid column (inbox batching:
 * `in`-filtered identity reads must behave like the real query builder).
 */
function matchesUuidFilter(
  value: string,
  filter: string | { in: string[] } | undefined,
): boolean {
  if (filter === undefined) return true;
  if (typeof filter === 'string') return value === filter;
  return filter.in.includes(value);
}

interface ServiceShape {
  id: string;
  applianceCategoryId: string;
  nameAr: string;
  slug: string;
  descriptionAr: string | null;
}

export interface TechnicianWithServices extends TechnicianProfileRow {
  services: Array<{ service: ServiceShape }>;
}

export function createFakePrisma(): FakePrismaClient {
  return new FakePrismaClient();
}

export type { FakePrismaClient };
