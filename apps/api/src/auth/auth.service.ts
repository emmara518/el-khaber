/**
 * Auth service. Owns user/refresh-token lifecycle and session creation.
 *
 * Security properties (per docs/05_TECH_ARCHITECTURE.md §6, §11 and
 * docs/10_ENGINEERING_RULES.md §24):
 *   - Passwords are stored as argon2id hashes. Plaintext is never persisted.
 *   - Refresh tokens are stored as SHA-256 hashes. The raw token is
 *     returned to the client exactly once at issuance.
 *   - Refresh tokens are rotated. Reuse of a previously rotated token
 *     causes the entire family to be revoked (replay detection).
 *   - The role stored on the User record is the only authority. The
 *     registration request may suggest a role, but the server validates
 *     it against the allowed set and persists it verbatim.
 */

import { randomUUID } from 'node:crypto';

import {
  ROLE,
  type AuthSessionDto,
  type AuthUserDto,
  type Role,
} from '@khabir/shared-types';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type Prisma, type UserRole, UserStatus } from '@prisma/client';


import {
  AuthInvalidException,
  ConflictException,
  LoginLockedException,
  NotFoundException,
  ValidationException,
} from '../common/errors';
import { RateLimitService } from '../common/rate-limit/rate-limit.service';
import { SharedStoreLoginAttemptGuard } from '../common/rate-limit/shared-store-login-attempt.guard';
import { getConfig } from '../config/app.config';
import { PrismaService } from '../database/prisma.service';

import { hashPassword, verifyPassword } from './password';
import {
  PASSWORD_RESET_DELIVERY,
  type PasswordResetDeliveryPort,
} from './password-reset-delivery.port';
import { generateOpaqueToken, hashToken } from './token.util';

export interface RegisterInput {
  role: Role;
  phone?: string;
  email?: string;
  password: string;
}

export interface LoginInput {
  phone?: string;
  email?: string;
  password: string;
}

export interface AuthMetadata {
  userAgent?: string;
  ipAddress?: string;
}

/**
 * Scalar projection consumed by `toAuthUserDto` (GET /me, PATCH /me, login,
 * refresh). Deliberately excludes credentials (`passwordHash`) and internal
 * revocation state (`tokenVersion`) — the DTO carries public fields only.
 */
export const AUTH_USER_SELECT = {
  id: true,
  role: true,
  status: true,
  phone: true,
  email: true,
  phoneVerified: true,
  emailVerified: true,
  emailChangePending: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

/**
 * GET /me single-roundtrip shape: the public user fields plus the three
 * 1:1 role profiles so the role-appropriate avatar (customer avatar /
 * technician avatar / merchant logo) arrives with the row instead of a
 * second sequential query. Replaces the previous
 * `user.findUnique → profile.findFirst` chain (one roundtrip saved).
 */
export const AUTH_USER_PROFILE_SELECT = {
  ...AUTH_USER_SELECT,
  customerProfile: { select: { avatarUrl: true } },
  technicianProfile: { select: { avatarUrl: true } },
  merchantProfile: { select: { logoUrl: true } },
} satisfies Prisma.UserSelect;

/**
 * Canonicalize a phone to `+<digits>` so that common user variants of the
 * same number resolve to a single stored identity:
 *   "+201001112233", "201001112233", "01001112233" (Egyptian local)
 *   all canonicalize to "+201001112233".
 * Spaces, dashes and parentheses are stripped; a leading `00` (international
 * dial-out) is dropped. No country is invented: only 11-digit `0`-prefixed
 * numbers are treated as Egyptian local form (docs/01_PROJECT.md).
 */
export function canonicalizePhone(phone: string): string {
  let digits = phone.trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^0\d{10}$/u.test(digits)) digits = `20${digits.slice(1)}`;
  return `+${digits}`;
}

/** Candidate stored forms to match for a given user-typed phone. */
export function phoneVariants(phone: string): string[] {
  const canonical = canonicalizePhone(phone);
  const raw = phone.trim();
  return raw === canonical ? [canonical] : [...new Set([canonical, raw])];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly loginAttempts: SharedStoreLoginAttemptGuard,
    @Optional()
    @Inject(PASSWORD_RESET_DELIVERY)
    private readonly delivery?: PasswordResetDeliveryPort,
    @Optional()
    private readonly rateLimit?: RateLimitService,
  ) {}

  async register(input: RegisterInput, meta: AuthMetadata): Promise<AuthSessionDto> {
    if (input.role !== ROLE.customer && input.role !== ROLE.technician && input.role !== ROLE.merchant) {
      throw new ConflictException('Unsupported role');
    }

    const storedPhone = input.phone !== undefined ? canonicalizePhone(input.phone) : undefined;
    const existing = await this.prisma.user.findFirst({
      where: {
        // Only provided identifiers participate; Prisma validates UUID
        // parameters client-side, so no dummy-id sentinel may be used.
        OR: [
          ...(storedPhone !== undefined ? [{ phone: storedPhone }] : []),
          ...(input.phone !== undefined ? [{ phone: input.phone.trim() }] : []),
          ...(input.email !== undefined ? [{ email: input.email }] : []),
        ],
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('phone or email already in use');
    }

    const passwordHash = await hashPassword(input.password);
    let user: Awaited<ReturnType<typeof this.prisma.user.create>>;
    try {
      user = await this.prisma.user.create({
        data: {
          phone: storedPhone,
          email: input.email,
          passwordHash,
          role: input.role as UserRole,
          status:
            input.email !== undefined && getConfig().env === 'production'
              ? UserStatus.pending
              : UserStatus.active,
        },
      });
    } catch (error) {
      // A concurrent registration can claim the same normalized contact
      // between the pre-check and the insert. Preserve the canonical 409
      // contract instead of leaking a Prisma 500.
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('phone or email already in use');
      }
      throw error;
    }

    if (input.email !== undefined) {
      await this.issueSignupVerification(user.id, input.email);
    }

    return this.issueSession(
      { id: user.id, role: user.role as Role, status: user.status as UserStatus },
      meta,
    );
  }

  async login(input: LoginInput, meta: AuthMetadata): Promise<AuthSessionDto> {
    if (!input.phone && !input.email) {
      throw new AuthInvalidException();
    }
    const identifier = (input.phone ?? input.email ?? '').toLowerCase();
    const ip = meta.ipAddress ?? 'unknown';

    // Failed-attempt protection (Task 10D + F-1): a locked (identifier, ip)
    // pair — or a locked per-IP / per-identifier budget — is now an HONEST
    // 429 RATE_LIMITED with Retry-After, not a disguised AUTH_INVALID.
    // Enumeration safety is preserved: unknown identifiers accumulate
    // failures identically (below), so the lock — and therefore this
    // response — never reveals whether the account exists. Thresholds,
    // budgets, and lock durations are unchanged.
    if (await this.loginAttempts.isLocked(identifier, ip)) {
      throw new LoginLockedException(
        (await this.loginAttempts.lockedRetryAfterSeconds(identifier, ip)) ?? undefined,
      );
    }

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(input.phone !== undefined ? phoneVariants(input.phone).map((p) => ({ phone: p })) : []),
          ...(input.email !== undefined ? [{ email: input.email }] : []),
        ],
      },
    });
    if (!user) {
      // Enumeration safety: unknown identifiers accumulate failures the
      // same way known ones do, keeping lock behavior constant.
      await this.loginAttempts.recordFailure(identifier, ip);
      // Constant-time-ish: still verify a dummy hash to reduce timing leak.
      await verifyPassword(
        '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        input.password,
      ).catch(() => undefined);
      throw new AuthInvalidException();
    }
    const ok = await verifyPassword(user.passwordHash, input.password);
    if (!ok) {
      await this.loginAttempts.recordFailure(identifier, ip);
      throw new AuthInvalidException();
    }
    if (user.status !== UserStatus.active) {
      throw new AuthInvalidException('Account is not active');
    }

    await this.loginAttempts.recordSuccess(identifier, ip);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.issueSession(
      { id: user.id, role: user.role as Role, status: user.status as UserStatus },
      meta,
    );
  }

  /**
   * POST /auth/change-password. Re-authenticates the caller with the current
   * password, rejects a no-op rotation, then rotates the hash and invalidates
   * every existing session in one transaction: tokenVersion is bumped (so the
   * access token used for this request is rejected on its next use) and all
   * unrevoked refresh tokens are revoked with reason `password_change`.
   */
  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.currentPassword);
    if (!passwordOk) {
      throw new AuthInvalidException('Current password is incorrect');
    }
    if (input.newPassword === input.currentPassword) {
      throw new ValidationException('new password must differ from the current password', {
        new_password: 'Must differ from the current password',
      });
    }

    const passwordHash = await hashPassword(input.newPassword);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      });
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_change' },
      });
    });
  }

  async refresh(rawToken: string, meta: AuthMetadata): Promise<AuthSessionDto> {
    const tokenHash = hashToken(rawToken);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new AuthInvalidException('Invalid refresh token');
    }

    // If the token was already rotated or revoked, revoke the entire family
    // and treat as a replay attack.
    if (record.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'family_replay' },
      });
      throw new AuthInvalidException('Refresh token replay detected');
    }

    const user = record.user;
    if (user.status !== UserStatus.active) {
      throw new AuthInvalidException('Account is not active');
    }

    // Rotate atomically: only the request that flips revoked_at from NULL to
    // a timestamp may issue a successor. A concurrent request using the same
    // token loses this conditional update (count === 0) and is handled as a
    // replay, so one token can never produce two valid sessions.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'rotation' },
    });
    if (claimed.count !== 1) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'family_replay' },
      });
      throw new AuthInvalidException('Refresh token replay detected');
    }

    return this.issueSession(
      { id: user.id, role: user.role as Role, status: user.status as UserStatus },
      meta,
      record.familyId,
    );
  }

  async logout(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!record || record.revokedAt !== null) {
      return;
    }
    // Logout is a global security action: revoke every family, not just the
    // presented device's family. Refresh must not outlive a global logout.
    await this.prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'logout' },
    });
    // Invalidate every access token issued to this user before the logout.
    await this.revokeAllSessions(record.userId);
  }

  /**
   * Invalidate every access token issued to the user before this call by
   * incrementing tokenVersion. The guard rejects any JWT whose tokenVersion
   * lags the database, so revocation takes effect on the next request
   * rather than after the access-token TTL. Invoked on security events:
   * logout, password reset, and account suspension.
   */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  async findUserById(id: string): Promise<AuthUserDto> {
    // Latency chain (perf-remediation): this used to be three sequential
    // roundtrips (guard user check → full row → role-profile avatar). The
    // avatar now arrives with the row via the 1:1 profile relations, so the
    // handler costs one application query after the guard's authoritative
    // check; the email-change lookup runs only when a change is pending.
    // Same contract: missing user → 404; avatarUrl null when no profile.
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: AUTH_USER_PROFILE_SELECT,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const pendingEmail = user.emailChangePending ? await this.pendingEmailFor(id) : null;
    return toAuthUserDto(user, authUserAvatar(user), pendingEmail);
  }

  /**
   * The address awaiting verification, if any. Only unused, unexpired tokens
   * count: `User.email` keeps the verified old address until the token is
   * consumed (two-phase email change).
   */
  private async pendingEmailFor(userId: string): Promise<string | null> {
    const pending = await this.prisma.emailVerificationToken.findFirst({
      where: { userId, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { newEmail: true },
    });
    return pending?.newEmail ?? null;
  }

  /**
   * PATCH /me (docs/07_API.md §5). Updates the shared account contact
   * fields only. Security properties:
   *   - Role, status, and verification flags are NOT writable (zod
   *     strips unknown keys; only phone/email reach this method).
   *   - A REAL phone or email change requires the current password. It is
   *     verified exactly once even when both change together; unchanged
   *     (or format-equivalent) values do not require it.
   *   - Uniqueness is checked server-side (409 on clash), and the
   *     database unique constraint is the final authority (P2002 → 409).
   *   - A new phone resets phoneVerified. An email change is two-phase:
   *     `User.email` keeps the verified old address until the one-time
   *     token for the new address is consumed, so a stolen access token
   *     cannot redirect recovery mail.
   */
  async updateContactInfo(
    userId: string,
    input: { phone?: string; email?: string; currentPassword?: string },
  ): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const canonicalPhone =
      input.phone !== undefined ? canonicalizePhone(input.phone) : undefined;
    const phoneChanging =
      input.phone !== undefined &&
      canonicalPhone !== undefined &&
      canonicalPhone !== user.phone;
    const emailChanging = input.email !== undefined && input.email !== user.email;

    const data: {
      phone?: string;
      phoneVerified?: boolean;
      emailChangePending?: boolean;
    } = {};

    if (phoneChanging || emailChanging) {
      if (input.currentPassword === undefined || input.currentPassword.length === 0) {
        throw new ValidationException(
          'current_password is required to change contact details',
          { current_password: 'Required' },
        );
      }
      const passwordOk = await verifyPassword(user.passwordHash, input.currentPassword);
      if (!passwordOk) {
        throw new AuthInvalidException('Current password is incorrect');
      }
    }

    if (phoneChanging && input.phone !== undefined && canonicalPhone !== undefined) {
      // Canonicalize on write (same rule as register/login) so a contact
      // channel can never be stored in a format-variant duplicate of an
      // existing identity. The clash search covers every stored variant of
      // the typed number (canonical ∪ raw), mirroring `login`.
      const clash = await this.prisma.user.findFirst({
        where: {
          OR: phoneVariants(input.phone).map((p) => ({ phone: p })),
        },
        select: { id: true },
      });
      if (clash !== null && clash.id !== userId) {
        throw new ConflictException('phone already in use');
      }
      data.phone = canonicalPhone;
      data.phoneVerified = false;
    }

    if (emailChanging && input.email !== undefined) {
      // Check uniqueness before issuing. The address is NOT written to
      // User.email yet: the old address stays active (and reset-capable)
      // until the new one proves ownership.
      const clash = await this.prisma.user.findUnique({ where: { email: input.email } });
      if (clash !== null && clash.id !== userId) {
        throw new ConflictException('email already in use');
      }
      data.emailChangePending = true;
    }

    let updated: Prisma.UserGetPayload<Record<string, never>>;
    try {
      updated = await this.prisma.user.update({ where: { id: userId }, data });
    } catch (error) {
      // Concurrent registration claimed the same contact channel between
      // the check above and this write (P2002 unique violation).
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('phone or email already in use');
      }
      throw error;
    }

    if (emailChanging && input.email !== undefined) {
      await this.issueEmailVerification(userId, input.email);
    }

    // The pending-address read (only when a change is actually pending) and
    // the role-profile avatar read are independent: run them concurrently
    // instead of back-to-back (one cross-region roundtrip saved on PATCH).
    const [pendingEmail, avatarUrl] = await Promise.all([
      emailChanging && input.email !== undefined
        ? Promise.resolve<string | null>(input.email)
        : updated.emailChangePending
          ? this.pendingEmailFor(userId)
          : Promise.resolve<string | null>(null),
      this.profileAvatarUrl(userId, updated.role as Role),
    ]);

    return toAuthUserDto(updated, avatarUrl, pendingEmail);
  }

  /**
   * Consumes a one-time email-change verification token. The token is
   * bound to the exact new address; a later email change invalidates it.
   * Consuming it is the ONLY place the pending address becomes
   * `User.email` — the old address stayed active until this point.
   * A concurrent unique conflict on the address is reported as 409.
   */
  async verifyEmailChange(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });
    const now = new Date();

    if (
      record === null ||
      record.usedAt !== null ||
      record.expiresAt.getTime() <= now.getTime()
    ) {
      throw new AuthInvalidException('Invalid or expired email verification token');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.emailVerificationToken.updateMany({
          where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (claimed.count !== 1) {
          throw new AuthInvalidException('Invalid or expired email verification token');
        }
        await tx.user.update({
          where: { id: record.userId },
          data: {
            email: record.newEmail,
            emailVerified: true,
            emailChangePending: false,
          },
        });
      });
    } catch (error) {
      // Another account claimed the address between the PATCH check and
      // this commit. The transaction rolls back, so the token stays unused.
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('email already in use');
      }
      throw error;
    }
  }

  /**
   * Consumes either a signup-verification token or an email-change token.
   * Signup tokens activate the account; email-change tokens swap the address.
   */
  async verifyEmailToken(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const signup = await this.prisma.signupVerificationToken.findUnique({
      where: { tokenHash },
    });
    if (signup !== null) {
      await this.verifySignupEmail(rawToken);
      return;
    }
    await this.verifyEmailChange(rawToken);
  }

  /**
   * Re-sends signup verification without revealing whether an address is
   * registered or already verified. A per-email bucket bounds mail flooding;
   * the response is deliberately indistinguishable in every case.
   */
  async resendSignupVerification(emailInput: string): Promise<void> {
    const email = emailInput.trim().toLowerCase();
    if (this.rateLimit !== undefined) {
      const limit = await this.rateLimit.checkLimit('signup-verification', email);
      if (!limit.allowed) return;
    }
    const user = await this.prisma.user.findFirst({
      where: { email },
      select: { id: true, email: true, emailVerified: true },
    });
    if (
      user === null ||
      user.emailVerified ||
      user.email === null ||
      user.email.toLowerCase() !== email
    ) {
      return;
    }
    await this.issueSignupVerification(user.id, user.email);
  }

  private async verifySignupEmail(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const record = await this.prisma.signupVerificationToken.findUnique({
      where: { tokenHash },
    });
    const now = new Date();
    if (
      record === null ||
      record.usedAt !== null ||
      record.expiresAt.getTime() <= now.getTime()
    ) {
      throw new AuthInvalidException('Invalid or expired email verification token');
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.signupVerificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AuthInvalidException('Invalid or expired email verification token');
      }
      const activated = await tx.user.updateMany({
        where: { id: record.userId, email: record.email },
        data: {
          emailVerified: true,
          emailChangePending: false,
          status: UserStatus.active,
          tokenVersion: { increment: 1 },
        },
      });
      if (activated.count !== 1) {
        throw new AuthInvalidException('Invalid or expired email verification token');
      }
      // A pending registration received a session while unverified. That
      // refresh token must not become a usable session merely because the
      // account is activated later; verification forces a fresh login.
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'email_verified' },
      });
    });
  }

  private async issueSignupVerification(userId: string, email: string): Promise<void> {
    const rawToken = generateOpaqueToken(48);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.signupVerificationToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.signupVerificationToken.create({
        data: { userId, email, tokenHash, expiresAt },
      });
    });

    if (this.delivery?.sendEmailVerification === undefined) {
      new Logger(AuthService.name).warn(
        'signup verification delivery is not configured; account remains unverified',
      );
      return;
    }
    try {
      await this.delivery.sendEmailVerification({ contact: { email }, rawToken });
    } catch (error: unknown) {
      const status = error instanceof Error ? error.name : 'unknown error';
      new Logger(AuthService.name).warn(
        `signup verification delivery failed (token not logged): ${status}`,
      );
    }
  }

  /**
   * Issues a single live verification link for a pending address. The raw
   * token is only handed to the delivery adapter; the database stores its
   * SHA-256 hash. Delivery failure leaves the pending state in place so the
   * address cannot be used for recovery; the user can change it again with
   * the current password.
   */
  private async issueEmailVerification(userId: string, email: string): Promise<void> {
    const rawToken = generateOpaqueToken(48);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.emailVerificationToken.create({
        data: { userId, newEmail: email, tokenHash, expiresAt },
      });
    });

    if (this.delivery?.sendEmailVerification === undefined) {
      new Logger(AuthService.name).warn(
        'email verification delivery is not configured; address remains pending',
      );
      return;
    }

    try {
      await this.delivery.sendEmailVerification({ contact: { email }, rawToken });
    } catch (error: unknown) {
      const status = error instanceof Error ? error.name : 'unknown error';
      new Logger(AuthService.name).warn(
        `email verification delivery failed (token not logged): ${status}`,
      );
    }
  }

  /**
   * Role-appropriate profile image for GET /me (WP-01, D6).
   *
   * The avatar lives on the role profile row (customer/technician avatar,
   * merchant logo) — never on the user record. Other roles keep working:
   * a missing profile row simply yields `avatarUrl: null` instead of an
   * error. Stored values are server-issued public URLs (or legacy
   * read-only values); writes go exclusively through the avatar
   * endpoints.
   */
  private async profileAvatarUrl(userId: string, role: Role): Promise<string | null> {
    if (role === ROLE.technician) {
      const row = await this.prisma.technicianProfile.findFirst({
        where: { userId },
        select: { avatarUrl: true },
      });
      return row?.avatarUrl ?? null;
    }
    if (role === ROLE.merchant) {
      const row = await this.prisma.merchantProfile.findFirst({
        where: { userId },
        select: { logoUrl: true },
      });
      return row?.logoUrl ?? null;
    }
    const row = await this.prisma.customerProfile.findFirst({
      where: { userId },
      select: { avatarUrl: true },
    });
    return row?.avatarUrl ?? null;
  }

  private async issueSession(
    userRef: { id: string; role: Role; status: UserStatus },
    meta: AuthMetadata,
    familyId?: string,
  ): Promise<AuthSessionDto> {
    const config = getConfig();
    // Read the current tokenVersion from the database at issuance time so
    // the access token always carries the latest revocation state, even
    // if a security event bumped it concurrently with the login flow.
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userRef.id } });
    const accessToken = await this.jwt.signAsync(
      { sub: userRef.id, role: userRef.role, status: userRef.status, tokenVersion: user.tokenVersion },
      {
        secret: config.auth.accessSecret,
        issuer: config.auth.issuer,
        audience: config.auth.audience,
        expiresIn: config.auth.accessTtlSeconds,
      },
    );

    const rawRefresh = generateOpaqueToken(48);
    const tokenHash = hashToken(rawRefresh);
    const family = familyId ?? randomUUID();
    const expiresAt = new Date(Date.now() + config.auth.refreshTtlSeconds * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId: userRef.id,
        tokenHash,
        familyId: family,
        expiresAt,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
    });

    // The two session-read lookups (pending email-change address and the
    // role-profile avatar) are independent of each other and of the refresh
    // token write above: issue them concurrently instead of back-to-back
    // (one cross-region roundtrip saved on login/refresh).
    const [pendingEmail, avatarUrl] = await Promise.all([
      user.emailChangePending
        ? this.pendingEmailFor(userRef.id)
        : Promise.resolve<string | null>(null),
      this.profileAvatarUrl(userRef.id, userRef.role),
    ]);

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresIn: config.auth.accessTtlSeconds,
      user: toAuthUserDto(user, avatarUrl, pendingEmail),
    };
  }
}

/**
 * Role-appropriate avatar from the joined GET /me row (see
 * AUTH_USER_PROFILE_SELECT): technician avatar, merchant logo, or customer
 * avatar. A missing profile row yields null — identical to the per-role
 * `profileAvatarUrl` lookups this replaces on the read path.
 */
function authUserAvatar(
  user: Prisma.UserGetPayload<{ select: typeof AUTH_USER_PROFILE_SELECT }>,
): string | null {
  if (user.role === ROLE.technician) {
    return user.technicianProfile?.avatarUrl ?? null;
  }
  if (user.role === ROLE.merchant) {
    return user.merchantProfile?.logoUrl ?? null;
  }
  return user.customerProfile?.avatarUrl ?? null;
}

/** Prisma unique-constraint violation (P2002). */
function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2002'
  );
}

/**
 * The fields `toAuthUserDto` consumes. Any row that provides them
 * structurally qualifies — the full model (login/update paths) and the
 * narrowed GET /me projection (AUTH_USER_PROFILE_SELECT) alike.
 */
type AuthUserProjection = Pick<
  Prisma.UserGetPayload<Record<string, never>>,
  | 'id'
  | 'role'
  | 'status'
  | 'phone'
  | 'email'
  | 'phoneVerified'
  | 'emailVerified'
  | 'emailChangePending'
  | 'createdAt'
>;

export function toAuthUserDto(
  user: AuthUserProjection,
  avatarUrl: string | null = null,
  pendingEmail: string | null = null,
): AuthUserDto {
  return {
    id: user.id,
    role: user.role as Role,
    status: user.status as UserStatus,
    phone: user.phone,
    email: user.email,
    phoneVerified: user.phoneVerified,
    emailVerified: user.emailVerified,
    // Two-phase email change state: User.email stays the verified old
    // address until the one-time token for pendingEmail is consumed.
    emailChangePending: user.emailChangePending,
    pendingEmail,
    createdAt: user.createdAt.toISOString(),
    // WP-01 (D6): role-appropriate profile image (public URL or null).
    // Callers that cannot resolve a profile pass the default null.
    avatarUrl,
  };
}
