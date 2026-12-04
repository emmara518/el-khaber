/**
 * Shared zod schemas for the admin authentication surface.
 *
 * Kept in one module so the legacy body-token endpoints and the
 * browser cookie-session endpoints validate identical credentials.
 */

import { z } from 'zod';

export const adminLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export const adminRefreshSchema = z.object({
  refreshToken: z.string().min(20).max(4096),
});

export const adminLogoutSchema = z.object({
  refreshToken: z.string().min(20).max(4096),
});

export const adminMfaVerifySchema = z.object({
  challengeToken: z.string().min(20).max(4096),
  code: z.string().trim().min(6).max(32),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type AdminRefreshInput = z.infer<typeof adminRefreshSchema>;
export type AdminLogoutInput = z.infer<typeof adminLogoutSchema>;
export type AdminMfaVerifyInput = z.infer<typeof adminMfaVerifySchema>;
