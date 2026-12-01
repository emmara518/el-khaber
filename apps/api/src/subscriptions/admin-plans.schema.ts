/**
 * ADMIN plan-management validation schemas (docs/08_SUBSCRIPTIONS.md §17,
 * docs/09_ADMIN.md §12).
 *
 * Deliberately MODULE-LOCAL (not @khabir/shared-validation): the plan
 * payload is subscription-domain-specific and another sprint agent is
 * concurrently editing the shared package — a local schema file avoids
 * merge conflicts while keeping the exact same zod style.
 *
 * Schema-faithful bounds (apps/api/prisma/schema.prisma):
 *  - `billing_interval` is VarChar(32) BOUNDED TEXT — there is NO enum
 *    (commented reported drift: interval values are not defined by the
 *    docs). Validated as a conservative machine token, never a closed
 *    list that would invent commercial policy.
 *  - `currency` is VarChar(8); the seed uses 'EGP' and NO supported-list
 *    validation is coded anywhere, so the value is normalized but not
 *    restricted to an invented list.
 *  - `price` is Decimal(10,2): 0 ≤ price ≤ 99,999,999.99. The API never
 *    proposes values — the OWNER sets real prices through this surface.
 *  - `subscription_plans` has NO description column (checked), so
 *    description editing is NOT offered; nameAr/nameEn are editable.
 */

import { paginationSchema } from '@khabir/shared-validation';
import { z } from 'zod';

const uuidParam = z.string().uuid();

/** VarChar(32) machine token (`monthly`, `quarterly`, …). Lowercase. */
const billingIntervalSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[a-z][a-z0-9_-]*$/u, 'billing_interval must be a lowercase token (max 32 chars)');

/** VarChar(8); normalized to upper case to match the seeded 'EGP'. */
const currencySchema = z
  .string()
  .trim()
  .min(1)
  .max(8)
  .regex(/^[A-Za-z0-9]+$/u, 'currency must be an alphanumeric code')
  .transform((value) => value.toUpperCase());

/** Decimal(10,2): the full representable range, never negative. */
const priceSchema = z.number().min(0).max(99999999.99);

/**
 * PATCH /admin/plans/:id — every field optional; at least one required.
 * `name_en` accepts null to clear the optional English display name
 * (mirrors the nullable Prisma column).
 */
export const adminPlanUpdateSchema = z
  .object({
    name_ar: z.string().trim().min(1).max(255).optional(),
    name_en: z
      .union([z.string().trim().min(1).max(255), z.literal(null)])
      .optional(),
    price: priceSchema.optional(),
    currency: currencySchema.optional(),
    billing_interval: billingIntervalSchema.optional(),
    is_active: z.boolean().optional(),
    sort_order: z.number().int().min(0).max(9999).optional(),
  })
  .refine(
    (value) =>
      value.name_ar !== undefined ||
      value.name_en !== undefined ||
      value.price !== undefined ||
      value.currency !== undefined ||
      value.billing_interval !== undefined ||
      value.is_active !== undefined ||
      value.sort_order !== undefined,
    { message: 'at least one field is required' },
  );
export type AdminPlanUpdateInput = z.infer<typeof adminPlanUpdateSchema>;

/** POST /admin/plans/:id/entitlements — attach (limit optional, ≥ 1). */
export const adminPlanEntitlementAttachSchema = z.object({
  entitlement_id: uuidParam,
  limit_value: z.number().int().min(1).max(1000000000).optional(),
});
export type AdminPlanEntitlementAttachInput = z.infer<typeof adminPlanEntitlementAttachSchema>;

/** GET /admin/subscriptions?status=&page=&limit= — active-subscriptions view. */
export const adminSubscriptionListQuerySchema = paginationSchema.extend({
  status: z.enum(['active', 'trialing', 'past_due', 'cancelled', 'expired', 'pending']).optional(),
});
export type AdminSubscriptionListQuery = z.infer<typeof adminSubscriptionListQuerySchema>;
