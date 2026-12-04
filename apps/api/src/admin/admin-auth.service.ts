/**
 * Admin authentication service. Separate authority boundary from the
 * three end-user roles. Admin accounts are NOT created via a public
 * registration flow — they are seeded or created out-of-band.
 *
 * Source: docs/09_ADMIN.md §2, §3, §19 and docs/10_ENGINEERING_RULES.md §14, §18.
 */

import { randomUUID } from 'node:crypto';

import {
  USER_STATUS,
  type AuthSessionDto,
  type AuthUserDto,
  type Role,
  type UserStatus,
} from '@khabir/shared-types';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { verifyPassword } from '../auth/password';
import { generateOpaqueToken, hashToken } from '../auth/token.util';
import {
  AuthInvalidException,
  ForbiddenException,
  LoginLockedException,
  NotFoundException,
} from '../common/errors';
import { SharedStoreLoginAttemptGuard } from '../common/rate-limit/shared-store-login-attempt.guard';
import { getConfig } from '../config/app.config';
import { PrismaService } from '../database/prisma.service';

import {
  decryptMfaSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyTotp,
} from './admin-mfa';

export const ADMIN_MFA_CHALLENGE_TTL_SECONDS = 300;

export interface AdminMfaChallengeDto {
  readonly mfaRequired: true;
  readonly challengeToken: string;
  readonly expiresIn: number;
}

export interface AdminLoginInput {
  email: string;
  password: string;
}

interface AdminMfaChallengePayload {
  sub: string;
  kind: 'admin_mfa';
  purpose: 'login';
  tokenVersion: number;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface AdminMetadata {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly loginAttempts: SharedStoreLoginAttemptGuard,
  ) {}

  async login(
    input: AdminLoginInput,
    meta: AdminMetadata,
  ): Promise<AuthSessionDto | AdminMfaChallengeDto> {
    const identifier = input.email.toLowerCase();
    const ip = meta.ipAddress ?? 'unknown';

    // Same failed-attempt protection as the user login (Task 10D §6, §10).
    // F-1 alignment: the lock signal is HONEST here too — 429 RATE_LIMITED
    // with Retry-After instead of a disguised AUTH_INVALID. Enumeration
    // safety is unchanged (unknown admin emails lock identically below).
    if (await this.loginAttempts.isLocked(identifier, ip, 'admin')) {
      throw new LoginLockedException(
        (await this.loginAttempts.lockedRetryAfterSeconds(identifier, ip, 'admin')) ?? undefined,
      );
    }

    const admin = await this.prisma.adminUser.findUnique({ where: { email: input.email } });
    if (!admin) {
      await this.loginAttempts.recordFailure(identifier, ip, 'admin');
      // Constant-time-ish: still verify a dummy hash.
      await verifyPassword(
        '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        input.password,
      ).catch(() => undefined);
      throw new AuthInvalidException();
    }
    const ok = await verifyPassword(admin.passwordHash, input.password);
    if (!ok) {
      await this.loginAttempts.recordFailure(identifier, ip, 'admin');
      throw new AuthInvalidException();
    }
    if (admin.status !== USER_STATUS.active) {
      throw new AuthInvalidException('Account is not active');
    }

    await this.loginAttempts.recordSuccess(identifier, ip, 'admin');

    // TEMPORARY owner-approved MFA bypass, scoped to an explicit allow-list.
    // MFA enrollment (secret + recovery codes) is left untouched, so clearing
    // ADMIN_MFA_BYPASS_EMAILS restores the TOTP step without re-enrollment.
    const bypassEmails = (process.env['ADMIN_MFA_BYPASS_EMAILS'] ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.length > 0);
    if (
      admin.mfaEnabledAt !== null &&
      admin.mfaSecretEncrypted !== null &&
      bypassEmails.includes(admin.email.toLowerCase())
    ) {
      await this.prisma.auditLog.create({
        data: {
          entityType: 'admin_user',
          entityId: admin.id,
          action: 'admin.login.mfa_bypassed',
          afterJson: { email: admin.email, reason: 'owner_approved_temporary_bypass' },
        },
      });
      return this.issueSession(
        { id: admin.id, role: admin.role, status: admin.status as UserStatus },
        meta,
      );
    }

    if (admin.mfaEnabledAt === null || admin.mfaSecretEncrypted === null) {
      throw new ForbiddenException('MFA enrollment required');
    }

    const config = getConfig();
    const challengeToken = await this.jwt.signAsync(
      {
        sub: admin.id,
        kind: 'admin_mfa',
        purpose: 'login',
        tokenVersion: admin.tokenVersion,
      },
      {
        secret: config.adminAuth.accessSecret,
        issuer: config.adminAuth.issuer,
        audience: config.adminAuth.audience,
        expiresIn: ADMIN_MFA_CHALLENGE_TTL_SECONDS,
      },
    );

    return {
      mfaRequired: true,
      challengeToken,
      expiresIn: ADMIN_MFA_CHALLENGE_TTL_SECONDS,
    };
  }

  async verifyMfa(
    challengeToken: string,
    code: string,
    meta: AdminMetadata,
  ): Promise<AuthSessionDto> {
    const config = getConfig();
    let payload: AdminMfaChallengePayload;
    try {
      payload = await this.jwt.verifyAsync<AdminMfaChallengePayload>(challengeToken, {
        secret: config.adminAuth.accessSecret,
        issuer: config.adminAuth.issuer,
        audience: config.adminAuth.audience,
      });
    } catch {
      throw new AuthInvalidException('Invalid or expired MFA challenge');
    }
    if (payload.kind !== 'admin_mfa' || payload.purpose !== 'login') {
      throw new AuthInvalidException('Invalid MFA challenge');
    }

    const admin = await this.prisma.adminUser.findUnique({ where: { id: payload.sub } });
    if (admin === null || admin.status !== USER_STATUS.active) {
      throw new AuthInvalidException('Account is not active');
    }
    if (admin.tokenVersion !== payload.tokenVersion) {
      throw new AuthInvalidException('MFA challenge has been revoked');
    }
    if (admin.mfaEnabledAt === null || admin.mfaSecretEncrypted === null) {
      throw new AuthInvalidException('MFA is not configured');
    }

    let secret: string;
    try {
      secret = decryptMfaSecret(admin.mfaSecretEncrypted);
    } catch {
      throw new AuthInvalidException('MFA configuration is invalid');
    }

    const match = verifyTotp(secret, code, admin.mfaLastUsedCounter);
    if (match !== null) {
      const claimed = await this.prisma.adminUser.updateMany({
        where: {
          id: admin.id,
          OR: [
            { mfaLastUsedCounter: null },
            { mfaLastUsedCounter: { lt: match.counter } },
          ],
        },
        data: { mfaLastUsedCounter: match.counter },
      });
      if (claimed.count !== 1) {
        throw new AuthInvalidException('Invalid MFA code');
      }
    } else {
      const recoveryCode = await this.prisma.adminMfaRecoveryCode.findFirst({
        where: {
          adminId: admin.id,
          codeHash: hashRecoveryCode(normalizeRecoveryCode(code)),
          usedAt: null,
        },
      });
      if (recoveryCode === null) {
        throw new AuthInvalidException('Invalid MFA code');
      }
      const claimed = await this.prisma.adminMfaRecoveryCode.updateMany({
        where: { id: recoveryCode.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new AuthInvalidException('Invalid MFA code');
      }
      await this.prisma.adminRefreshToken.updateMany({
        where: { adminId: admin.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'mfa_recovery' },
      });
      await this.revokeAllSessions(admin.id);
    }

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    return this.issueSession(
      { id: admin.id, role: admin.role, status: admin.status as UserStatus },
      meta,
    );
  }

  async refresh(rawToken: string, meta: AdminMetadata): Promise<AuthSessionDto> {
    const tokenHash = hashToken(rawToken);
    const record = await this.prisma.adminRefreshToken.findUnique({
      where: { tokenHash },
      include: { admin: true },
    });
    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new AuthInvalidException('Invalid refresh token');
    }
    if (record.revokedAt !== null) {
      await this.prisma.adminRefreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'family_replay' },
      });
      throw new AuthInvalidException('Refresh token replay detected');
    }
    if (record.admin.status !== USER_STATUS.active) {
      throw new AuthInvalidException('Account is not active');
    }
    const claimed = await this.prisma.adminRefreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'rotation' },
    });
    if (claimed.count !== 1) {
      await this.prisma.adminRefreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'family_replay' },
      });
      throw new AuthInvalidException('Refresh token replay detected');
    }
    return this.issueSession(
      { id: record.admin.id, role: record.admin.role, status: record.admin.status as UserStatus },
      meta,
      record.familyId,
    );
  }

  async logout(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const record = await this.prisma.adminRefreshToken.findUnique({ where: { tokenHash } });
    if (!record || record.revokedAt !== null) {
      return;
    }
    // Logout is global for this admin authority: revoke every family.
    await this.prisma.adminRefreshToken.updateMany({
      where: { adminId: record.adminId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'logout' },
    });
    // Invalidate every admin access token issued before the logout.
    await this.revokeAllSessions(record.adminId);
  }

  /**
   * Invalidate every admin access token issued before this call by
   * incrementing tokenVersion — the same immediate-revocation mechanism
   * as AuthService.revokeAllSessions, on the admin authority boundary.
   */
  async revokeAllSessions(adminId: string): Promise<void> {
    await this.prisma.adminUser.update({
      where: { id: adminId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  async findAdminById(id: string): Promise<AuthUserDto> {
    const admin = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!admin) {
      throw new NotFoundException('Admin not found');
    }
    return {
      id: admin.id,
      // Admin roles are a separate authority from the three end-user roles,
      // but AuthUserDto only models end-user Role. The real admin role is
      // returned here (cast) so API consumers see truthful identity; the
      // JWT `kind: 'admin'` claim plus the separate admin secret remain the
      // authorization boundary, never this display value.
      role: admin.role as Role,
      status: admin.status as UserStatus,
      phone: null,
      email: admin.email,
      phoneVerified: false,
      emailVerified: false,
      emailChangePending: false,
      pendingEmail: null,
      createdAt: admin.createdAt.toISOString(),
      // WP-01: admins have no profile image (separate authority, no
      // avatar row). Null keeps the shared AuthUserDto contract exact.
      avatarUrl: null,
    };
  }

  private async issueSession(
    adminRef: { id: string; role: string; status: UserStatus },
    meta: AdminMetadata,
    familyId?: string,
  ): Promise<AuthSessionDto> {
    const config = getConfig();
    // Read the current tokenVersion from the database at issuance time so
    // the access token always carries the latest revocation state.
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: adminRef.id } });
    const accessToken = await this.jwt.signAsync(
      {
        sub: adminRef.id,
        role: adminRef.role,
        status: adminRef.status,
        kind: 'admin',
        tokenVersion: admin.tokenVersion,
      },
      {
        secret: config.adminAuth.accessSecret,
        issuer: config.adminAuth.issuer,
        audience: config.adminAuth.audience,
        expiresIn: config.adminAuth.accessTtlSeconds,
      },
    );

    const rawRefresh = generateOpaqueToken(48);
    const tokenHash = hashToken(rawRefresh);
    const family = familyId ?? randomUUID();
    const expiresAt = new Date(Date.now() + config.adminAuth.refreshTtlSeconds * 1000);
    await this.prisma.adminRefreshToken.create({
      data: {
        adminId: adminRef.id,
        tokenHash,
        familyId: family,
        expiresAt,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresIn: config.adminAuth.accessTtlSeconds,
      user: {
        id: admin.id,
        role: admin.role as Role,
        status: admin.status as UserStatus,
        phone: null,
        email: admin.email,
        phoneVerified: false,
        emailVerified: false,
        emailChangePending: false,
        pendingEmail: null,
        createdAt: admin.createdAt.toISOString(),
        // WP-01: admins have no profile image (see findAdminById).
        avatarUrl: null,
      },
    };
  }
}
