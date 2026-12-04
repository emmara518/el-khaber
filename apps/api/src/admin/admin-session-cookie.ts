/**
 * Admin browser-session cookies (P3-6 remediation).
 *
 * The admin web app used to persist the admin access + refresh tokens in
 * localStorage. This module gives the admin authority the same
 * server-managed browser session shape already used by the end-user web
 * session (`auth/web-session-cookie.ts`), with admin-specific names,
 * header, and cookie path:
 *
 *   - refresh token: HttpOnly + SameSite=Lax (+ Secure in production),
 *     scoped to the admin API path so it is never sent to user endpoints;
 *   - CSRF nonce: double-submit cookie echoed by the client in
 *     `x-khabir-admin-csrf` for every cookie-authenticated state change
 *     (refresh / logout);
 *   - access token: never stored in a cookie and never persisted by the
 *     admin client; it stays in memory and is sent as a Bearer token.
 *
 * Authorization remains server-side and separate from the end-user
 * authority: cookies only carry the refresh secret, and every admin
 * request is still authenticated by `JwtAuthGuard` against the admin
 * JWT secret + database role/status/tokenVersion.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';

import { ForbiddenException } from '@nestjs/common';

import { getConfig } from '../config/app.config';

import type { Request, Response } from 'express';

export const ADMIN_SESSION_COOKIE = 'khabir_admin_session';
export const ADMIN_CSRF_COOKIE = 'khabir_admin_csrf';
export const ADMIN_CSRF_HEADER = 'x-khabir-admin-csrf';

/**
 * Restrict both cookies to the admin API subtree. With the default
 * `api/v1` prefix this is `/api/v1/admin`, so the refresh secret is not
 * sent to `/api/v1/auth/*` or any other route.
 */
function adminCookiePath(): string {
  const prefix = getConfig().globalPrefix.replace(/^\/+|\/+$/gu, '');
  return prefix.length > 0 ? `/${prefix}/admin` : '/admin';
}

function baseCookieOptions() {
  const config = getConfig();
  return {
    sameSite: 'lax' as const,
    secure: config.env === 'production',
    path: adminCookiePath(),
  };
}

function sessionCookieOptions() {
  return { ...baseCookieOptions(), httpOnly: true };
}

function csrfCookieOptions() {
  // The double-submit nonce must be readable by the admin client. It is
  // NOT an authentication credential: the HttpOnly session cookie above
  // is the only secret cookie.
  return { ...baseCookieOptions(), httpOnly: false };
}

export function setAdminSessionCookies(
  res: Response,
  refreshToken: string,
  csrfToken: string,
): void {
  const maxAge = getConfig().adminAuth.refreshTtlSeconds * 1000;
  res.cookie(ADMIN_SESSION_COOKIE, refreshToken, { ...sessionCookieOptions(), maxAge });
  // Persistent like the session so a browser restart can restore the
  // session instead of forcing a fresh login while the refresh cookie is
  // still valid.
  res.cookie(ADMIN_CSRF_COOKIE, csrfToken, { ...csrfCookieOptions(), maxAge });
}

export function clearAdminSessionCookies(res: Response): void {
  res.clearCookie(ADMIN_SESSION_COOKIE, sessionCookieOptions());
  res.clearCookie(ADMIN_CSRF_COOKIE, csrfCookieOptions());
}

export function getAdminSessionRefreshToken(req: Request): string | null {
  const value = req.cookies?.[ADMIN_SESSION_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function getAdminCsrfCookie(req: Request): string | null {
  const value = req.cookies?.[ADMIN_CSRF_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function getAdminCsrfHeader(req: Request): string | null {
  const value = req.headers[ADMIN_CSRF_HEADER];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Double-submit CSRF check for cookie-authenticated admin state changes. */
export function assertAdminSessionCsrf(req: Request): void {
  const header = getAdminCsrfHeader(req);
  const cookie = getAdminCsrfCookie(req);
  if (header === null || cookie === null || !safeEqual(header, cookie)) {
    throw new ForbiddenException('ADMIN_WEB_CSRF_MISMATCH');
  }
}

export function createAdminSessionCsrfToken(): string {
  return randomBytes(24).toString('hex');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}
