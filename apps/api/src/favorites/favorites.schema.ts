/**
 * Module-local validation for POST /favorites (docs/07_API.md §13).
 *
 * Kept local on purpose: packages/shared-validation is the ratified
 * contract package owned by another workstream — a favorites schema
 * does not exist there yet, and this module must not edit it.
 */

import { z } from 'zod';

const uuid = z.string().uuid();

/** Exactly one target kind must be supplied (technician XOR merchant). */
export const createFavoriteSchema = z
  .object({
    technician_id: uuid.optional(),
    merchant_id: uuid.optional(),
  })
  .strict()
  .refine(
    (value) =>
      (value.technician_id === undefined) !== (value.merchant_id === undefined),
    { message: 'Provide exactly one of technician_id or merchant_id' },
  );

export type CreateFavoriteBody = z.infer<typeof createFavoriteSchema>;
