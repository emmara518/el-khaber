/**
 * Admin KYC review queue.
 *
 * - List/detail expose submission + document METADATA only.
 * - Document bytes are reachable exclusively through short-lived
 *   presigned GETs (<= 300s) and every view is audited.
 * - Approve/reject run in one transaction: submission state + matching
 *   TechnicianProfile/MerchantProfile verificationStatus + audit +
 *   persisted user notification. Storage keys are never logged.
 */

import { buildPageMeta, ERROR_CODE } from '@khabir/shared-types';
import { Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import {
  ApiException,
  InvalidStateTransitionException,
  NotFoundException,
  ValidationException,
} from '../common/errors';
import { PrismaService } from '../database/prisma.service';
import { verificationNotification } from '../notifications/notification-events';
import { NotificationsService } from '../notifications/notifications.service';
import {
  detectMimeFromMagicBytes,
  isAllowedKycMime,
  isKycDocumentSizeAccepted,
  isKycKeyOwnedBy,
  missingRequiredKycDocuments,
  type KycDocumentTypeValue,
  type KycRoleValue,
} from '../storage/kyc-validation';
import {
  clampKycUrlTtl,
  KYC_MAGIC_BYTES_TO_READ,
  KYC_URL_TTL_MAX_SECONDS,
  readKycStoragePolicy,
} from '../storage/kyc.config';
import { isTrustedPreviewUrl } from '../storage/preview-url';
import { STORAGE_PORT, type StoragePort } from '../storage/storage.port';

import { toKycDocumentMetadata } from './kyc.mapper';

import type {
  AdminKycDecisionResult,
  AdminKycDocumentUrl,
  AdminKycSubmissionDetail,
  AdminKycSubmissionListItem,
  AdminKycUserSummary,
  KycStatusValue,
} from './kyc.types';


export interface AdminKycListQuery {
  status?: KycStatusValue;
  role?: KycRoleValue;
  page: number;
  limit: number;
}

const ADMIN_DOCUMENT_SELECT = {
  id: true,
  type: true,
  mimeType: true,
  byteSize: true,
  confirmedAt: true,
  createdAt: true,
};

const ADMIN_USER_SELECT = {
  id: true,
  phone: true,
  email: true,
};

@Injectable()
export class KycAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async listSubmissions(
    query: AdminKycListQuery,
  ): Promise<{ items: AdminKycSubmissionListItem[]; meta: ReturnType<typeof buildPageMeta> }> {
    const { page, limit } = query;
    const where = {
      ...(query.status !== undefined ? { status: query.status } : {}),
      ...(query.role !== undefined ? { role: query.role } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.kycSubmission.count({ where }),
      this.prisma.kycSubmission.findMany({
        where,
        orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          userId: true,
          role: true,
          status: true,
          version: true,
          submittedAt: true,
          reviewedAt: true,
          rejectionReason: true,
          createdAt: true,
          _count: { select: { documents: true } },
        },
      }),
    ]);

    const users = await this.loadUsers(rows.map((row) => row.userId));
    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        user: users.get(row.userId) ?? null,
        role: row.role as KycRoleValue,
        status: row.status as KycStatusValue,
        version: row.version,
        submittedAt: row.submittedAt?.toISOString() ?? null,
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        rejectionReason: row.rejectionReason,
        createdAt: row.createdAt.toISOString(),
        documentCount: row._count.documents,
      })),
      meta: buildPageMeta(page, limit, total),
    };
  }

  async getSubmission(submissionId: string): Promise<AdminKycSubmissionDetail> {
    const row = await this.prisma.kycSubmission.findFirst({
      where: { id: submissionId },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        version: true,
        submittedAt: true,
        reviewedAt: true,
        reviewedByAdminId: true,
        rejectionReason: true,
        createdAt: true,
        updatedAt: true,
        documents: {
          select: ADMIN_DOCUMENT_SELECT,
          orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
        },
      },
    });
    if (row === null) {
      throw new NotFoundException('KYC submission not found');
    }
    const user = await this.loadUser(row.userId);
    return {
      id: row.id,
      userId: row.userId,
      user,
      role: row.role as KycRoleValue,
      status: row.status as KycStatusValue,
      version: row.version,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewedByAdminId: row.reviewedByAdminId,
      rejectionReason: row.rejectionReason,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      documents: row.documents.map(toKycDocumentMetadata),
    };
  }

  /**
   * Short-lived presigned GET for one confirmed document (audited).
   *
   * Privacy/state boundary: a document is reviewable only after its owner
   * submitted the attempt (draft documents are still private), the stored
   * key must be a KYC key bound to that same submission (defence in depth
   * against a mis-bound row), and the object must still satisfy the KYC
   * size/MIME/magic-byte policy at view time. Any denial is audited without
   * leaking the reason to the caller (uniform 404).
   */
  async getDocumentUrl(adminId: string, documentId: string): Promise<AdminKycDocumentUrl> {
    const document = await this.prisma.kycDocument.findFirst({
      where: { id: documentId },
      select: {
        id: true,
        submissionId: true,
        type: true,
        storageKey: true,
        confirmedAt: true,
        submission: { select: { id: true, userId: true, status: true } },
      },
    });
    if (document === null || document.confirmedAt === null) {
      throw new NotFoundException('KYC document not found');
    }

    const deny = async (reason: string): Promise<never> => {
      await this.audit
        .log({
          actorAdminId: adminId,
          entityType: 'kyc_document',
          entityId: document.id,
          action: 'admin.kyc.document_view_denied',
          after: {
            submissionId: document.submissionId,
            documentType: document.type,
            submissionStatus: document.submission.status,
            reason,
          },
        })
        .catch(() => undefined);
      throw new NotFoundException('KYC document not found');
    };

    // Unsubmitted drafts are private: reviewing them is not part of the
    // review queue and would expose documents the owner never sent.
    if (document.submission.status === 'draft') {
      return deny('draft_submission');
    }

    // The persisted key must belong to this document's own submission and
    // match the generated KYC key shape. A row pointing anywhere else is
    // never resolved into a presigned URL.
    if (
      !isKycKeyOwnedBy(document.storageKey, document.submission.userId, document.submission.id)
    ) {
      return deny('invalid_storage_key');
    }

    // Re-validate the live object at preview time: the presigned PUT window
    // means the object could have been overwritten after confirmation.
    const { maxBytes } = readKycStoragePolicy();
    const header = await this.storage.head(document.storageKey);
    if (!header.exists) {
      return deny('missing_object');
    }
    if (header.sizeBytes === null || !isKycDocumentSizeAccepted(header.sizeBytes, maxBytes)) {
      return deny('invalid_object_size');
    }
    const declared = header.mimeType?.trim().toLowerCase() ?? null;
    if (declared !== null && !isAllowedKycMime(declared)) {
      return deny('invalid_object_mime');
    }
    const prefix = await this.storage.readPrefix(document.storageKey, KYC_MAGIC_BYTES_TO_READ);
    const sniffed = prefix === null ? null : detectMimeFromMagicBytes(prefix);
    if (sniffed === null || (declared !== null && sniffed !== declared)) {
      return deny('object_content_mismatch');
    }

    const grant = await this.storage.presignGet(document.storageKey);
    // Only the exact configured storage origin is a valid Admin preview.
    // This rejects arbitrary hosts, ports, schemes, credentials, fragments,
    // traversal paths, and non-routable adapter placeholders.
    if (!isTrustedPreviewUrl(grant.url, this.storage.previewOrigins())) {
      return deny('untrusted_preview_url');
    }
    // Policy ceiling enforced at the boundary: an adapter that ever issues a
    // longer-lived grant must not leak a review URL that outlives 300s.
    if (grant.expiresInSeconds > KYC_URL_TTL_MAX_SECONDS) {
      await this.audit
        .log({
          actorAdminId: adminId,
          entityType: 'kyc_document',
          entityId: document.id,
          action: 'admin.kyc.document_view_denied',
          after: {
            submissionId: document.submissionId,
            documentType: document.type,
            submissionStatus: document.submission.status,
            reason: 'ttl_exceeded',
          },
        })
        .catch(() => undefined);
      throw new ApiException(
        ERROR_CODE.INTERNAL_ERROR,
        'Storage issued a review URL beyond the KYC TTL ceiling',
        500,
      );
    }
    await this.audit.log({
      actorAdminId: adminId,
      entityType: 'kyc_document',
      entityId: document.id,
      action: 'admin.kyc.document_view',
      after: {
        submissionId: document.submissionId,
        documentType: document.type,
        submissionStatus: document.submission.status,
        expiresInSeconds: grant.expiresInSeconds,
      },
    });

    return {
      documentId: document.id,
      submissionId: document.submissionId,
      type: document.type as KycDocumentTypeValue,
      downloadUrl: grant.url,
      expiresInSeconds: clampKycUrlTtl(grant.expiresInSeconds),
    };
  }

  async approve(adminId: string, submissionId: string): Promise<AdminKycDecisionResult> {
    return this.decide(adminId, submissionId, 'approved');
  }

  async reject(
    adminId: string,
    submissionId: string,
    reason: string,
  ): Promise<AdminKycDecisionResult> {
    const trimmed = reason.trim();
    if (trimmed.length < 4) {
      throw new ValidationException('A rejection reason is required', {
        reason: 'Provide at least 4 characters',
      });
    }
    return this.decide(adminId, submissionId, 'rejected', trimmed);
  }

  private async verifyApprovalIntegrity(submissionId: string): Promise<void> {
    const documents = await this.prisma.kycDocument.findMany({
      where: { submissionId, confirmedAt: { not: null } },
      select: { storageKey: true, sha256: true, type: true },
    });
    if (documents.length === 0) {
      throw new ValidationException('Required KYC documents are missing');
    }
    for (const document of documents) {
      if (document.sha256 === null) {
        throw new ValidationException('KYC document integrity could not be verified', {
          [document.type]: 'Re-confirm the document before approval',
        });
      }
      let actualSha256: string | null;
      try {
        actualSha256 = await this.storage.sha256(document.storageKey);
      } catch {
        throw new ApiException(
          ERROR_CODE.INTERNAL_ERROR,
          'KYC document integrity verification failed',
          500,
        );
      }
      if (actualSha256 === null || actualSha256 !== document.sha256) {
        throw new ValidationException('KYC document integrity verification failed', {
          [document.type]: 'The stored document changed after confirmation',
        });
      }
    }
  }

  private async decide(
    adminId: string,
    submissionId: string,
    decision: 'approved' | 'rejected',
    reason?: string,
  ): Promise<AdminKycDecisionResult> {
    const now = new Date();
    if (decision === 'approved') {
      // Storage integrity re-hashing performs network I/O per document (R2
      // fetch + hash) and must NOT run inside the interactive transaction:
      // it can exceed the transaction timeout and roll the whole decision
      // back (observed in production). The state claim below re-validates
      // `status='pending'` atomically, so a concurrent decision that lands
      // between this check and the claim is still safely rejected.
      await this.verifyApprovalIntegrity(submissionId);
    }
    return this.prisma.$transaction(async (tx) => {
      const submission = await tx.kycSubmission.findFirst({
        where: { id: submissionId },
        select: { id: true, userId: true, role: true, status: true },
      });
      if (submission === null) {
        throw new NotFoundException('KYC submission not found');
      }
      if (submission.status !== 'pending') {
        throw new InvalidStateTransitionException('KYC submission is not pending review');
      }

      // Approval is an identity verification decision: it must never land
      // on an incomplete document set (rejection of an incomplete attempt
      // remains legitimate).
      if (decision === 'approved') {
        const confirmedDocuments = await tx.kycDocument.findMany({
          where: { submissionId, confirmedAt: { not: null } },
          select: { type: true, confirmedAt: true },
        });
        const missing = missingRequiredKycDocuments(
          submission.role as KycRoleValue,
          confirmedDocuments,
        );
        if (missing.length > 0) {
          const fields: Record<string, string> = {};
          for (const type of missing) {
            fields[type] = 'Document is missing or unconfirmed';
          }
          throw new ValidationException('Required KYC documents are missing', fields);
        }
      }

      const claimed = await tx.kycSubmission.updateMany({
        where: { id: submissionId, status: 'pending' },
        data: {
          status: decision,
          reviewedAt: now,
          reviewedByAdminId: adminId,
          rejectionReason: decision === 'rejected' ? (reason ?? null) : null,
        },
      });
      if (claimed.count === 0) {
        throw new InvalidStateTransitionException('KYC submission is not pending review');
      }

      const profileStatus = decision === 'approved' ? 'verified' : 'rejected';
      const profileUpdated =
        submission.role === 'technician'
          ? await tx.technicianProfile.updateMany({
              where: { userId: submission.userId },
              data: { verificationStatus: profileStatus },
            })
          : await tx.merchantProfile.updateMany({
              where: { userId: submission.userId },
              data: { verificationStatus: profileStatus },
            });
      if (profileUpdated.count === 0 && decision === 'approved') {
        // Approving without a profile row would leave a silently
        // unverified verified-KYC account. Rejection still proceeds
        // (nothing can be marked verified, and the user must be told).
        throw new InvalidStateTransitionException(
          'Account profile is missing; the verification decision was not applied',
        );
      }

      await this.audit.log(
        {
          actorAdminId: adminId,
          entityType: 'kyc_submission',
          entityId: submission.id,
          action: `admin.kyc.${decision}`,
          before: { status: 'pending' },
          after: {
            status: decision,
            userId: submission.userId,
            role: submission.role,
            profileUpdated: profileUpdated.count > 0,
            ...(reason !== undefined ? { reason } : {}),
          },
        },
        tx,
      );

      // Verification decisions are mandatory notifications (never gated by
      // user preferences); the payload carries ids/status only, no PII.
      await this.notifications.create(
        submission.userId,
        {
          ...verificationNotification(profileStatus, reason),
          dataJson: {
            submissionId: submission.id,
            kind: submission.role,
            status: profileStatus,
          },
        },
        tx,
      );

      return {
        id: submission.id,
        status: decision,
        reviewedAt: now.toISOString(),
        reviewedByAdminId: adminId,
      };
    });
  }

  private async loadUser(userId: string): Promise<AdminKycUserSummary | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: ADMIN_USER_SELECT,
    });
    return user === null ? null : { id: user.id, phone: user.phone, email: user.email };
  }

  private async loadUsers(userIds: string[]): Promise<Map<string, AdminKycUserSummary>> {
    const byId = new Map<string, AdminKycUserSummary>();
    const unique = [...new Set(userIds)];
    if (unique.length === 0) {
      return byId;
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: ADMIN_USER_SELECT,
    });
    for (const user of users) {
      byId.set(user.id, { id: user.id, phone: user.phone, email: user.email });
    }
    return byId;
  }
}



