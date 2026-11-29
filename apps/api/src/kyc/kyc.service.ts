/**
 * User-facing KYC submission lifecycle.
 *
 * 1. `getStatus` - latest submission for the caller's role with document
 *    metadata only (never storage keys or signed URLs).
 * 2. `createOrReuseSubmission` - exactly one active submission
 *    (draft|pending|approved) per user+role; a new version starts only
 *    after a rejection. Serialized on the owner row.
 * 3. `requestUploadUrl` - owner-only presigned PUT for a SERVER-generated
 *    key under `kyc/{userId}/{submissionId}/`; drafts only.
 * 4. `confirmDocument` - HEAD (size/MIME) + magic-byte verification, then
 *    binds/replaces the document row; invalid objects are deleted.
 * 5. `submit` - role-specific required documents must be confirmed before
 *    the submission moves to `pending`.
 *
 * Cross-account and cross-role ids behave as missing (uniform 404) so an
 * id never reveals another account's submission.
 */

import { randomUUID } from 'node:crypto';

import { ERROR_CODE } from '@khabir/shared-types';
import { Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import {
  ApiException,
  ForbiddenException,
  InvalidStateTransitionException,
  isUniqueConstraintError,
  NotFoundException,
  RateLimitedException,
  ValidationException,
} from '../common/errors';
import { RateLimitService } from '../common/rate-limit/rate-limit.service';
import { PrismaService } from '../database/prisma.service';
import {
  buildKycStorageKey,
  detectMimeFromMagicBytes,
  isAllowedKycMime,
  isKycDocumentSizeAccepted,
  isKycKeyOwnedBy,
  isKycRole,
  missingRequiredKycDocuments,
  requiredKycDocuments,
  type KycDocumentTypeValue,
  type KycMimeType,
  type KycRoleValue,
} from '../storage/kyc-validation';
import {
  clampKycUrlTtl,
  KYC_MAGIC_BYTES_TO_READ,
  KYC_URL_TTL_MAX_SECONDS,
  readKycStoragePolicy,
} from '../storage/kyc.config';
import { STORAGE_PORT, type StoragePort } from '../storage/storage.port';

import { toKycDocumentMetadata, toKycSubmissionView } from './kyc.mapper';

import type {
  KycCreateSubmissionResult,
  KycDocumentConfirmResult,
  KycDocumentUploadGrant,
  KycStatusValue,
  KycStatusView,
  KycSubmissionView,
} from './kyc.types';
import type { Role } from '@khabir/shared-types';


const DOCUMENT_SELECT = {
  id: true,
  type: true,
  mimeType: true,
  byteSize: true,
  confirmedAt: true,
  createdAt: true,
};

const SUBMISSION_SELECT = {
  id: true,
  userId: true,
  role: true,
  status: true,
  version: true,
  submittedAt: true,
  reviewedAt: true,
  rejectionReason: true,
  createdAt: true,
  updatedAt: true,
  documents: {
    select: DOCUMENT_SELECT,
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
};

const ACTIVE_STATUSES: KycStatusValue[] = ['draft', 'pending', 'approved'];

function uploadRejected(message: string): ApiException {
  return new ApiException(ERROR_CODE.UPLOAD_REJECTED, message, 400);
}

function requireKycRole(role: Role): KycRoleValue {
  if (!isKycRole(role)) {
    throw new ForbiddenException('KYC is available to technicians and merchants only');
  }
  return role;
}

@Injectable()
export class KycService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  /** Latest submission for the caller's role + document metadata. */
  async getStatus(userId: string, callerRole: Role): Promise<KycStatusView> {
    const role = requireKycRole(callerRole);
    const requiredDocuments = requiredKycDocuments(role);
    const row = await this.prisma.kycSubmission.findFirst({
      where: { userId, role },
      orderBy: [{ version: 'desc' as const }, { createdAt: 'desc' as const }],
      select: SUBMISSION_SELECT,
    });
    if (row === null) {
      return { submission: null, requiredDocuments, missingDocuments: requiredDocuments };
    }
    const submission = toKycSubmissionView(row);
    return {
      submission,
      requiredDocuments,
      missingDocuments: missingRequiredKycDocuments(role, submission.documents),
    };
  }

  /**
   * Reuses the active (draft|pending|approved) submission for the caller's
   * role, otherwise creates the next version. `version` increments only
   * after a rejection (or on the very first submission).
   */
  async createOrReuseSubmission(
    userId: string,
    callerRole: Role,
  ): Promise<KycCreateSubmissionResult> {
    const role = requireKycRole(callerRole);
    return this.prisma.$transaction(async (tx) => {
      // Serialize concurrent create requests for one owner so a second
      // request cannot create a parallel active draft.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;

      const active = await tx.kycSubmission.findFirst({
        where: { userId, role, status: { in: ACTIVE_STATUSES } },
        orderBy: [{ version: 'desc' as const }, { createdAt: 'desc' as const }],
        select: SUBMISSION_SELECT,
      });
      if (active !== null) {
        return { submission: toKycSubmissionView(active), created: false };
      }

      const latest = await tx.kycSubmission.findFirst({
        where: { userId, role },
        orderBy: [{ version: 'desc' as const }],
        select: { version: true },
      });
      const created = await tx.kycSubmission.create({
        data: {
          userId,
          role,
          status: 'draft',
          version: latest === null ? 1 : latest.version + 1,
        },
        select: SUBMISSION_SELECT,
      });
      await this.audit.log(
        {
          actorUserId: userId,
          entityType: 'kyc_submission',
          entityId: created.id,
          action: 'user.kyc.submission_create',
          after: { role, status: 'draft', version: created.version },
        },
        tx,
      );
      return { submission: toKycSubmissionView(created), created: true };
    });
  }

  /** Owner-only presigned PUT grant for a server-generated key. */
  async requestUploadUrl(
    userId: string,
    callerRole: Role,
    submissionId: string,
    type: KycDocumentTypeValue,
    mimeType: string,
  ): Promise<KycDocumentUploadGrant> {
    const role = requireKycRole(callerRole);
    const normalized = mimeType.trim().toLowerCase();
    if (!isAllowedKycMime(normalized)) {
      throw new ValidationException('Unsupported KYC document MIME type', {
        mime_type: 'Must be one of image/jpeg, image/png, image/webp',
      });
    }
    await this.requireOwnedDraft(userId, role, submissionId);

    // Upload grants are storage-cost bearing: bound them per account so a
    // valid technician/merchant account cannot mint unbounded presigned PUTs.
    const limit = await this.rateLimit.checkLimit('kyc-upload', `kyc-upload:${userId}`);
    if (!limit.allowed) {
      throw new RateLimitedException('Too many KYC document upload requests. Try again later.');
    }

    const key = buildKycStorageKey(userId, submissionId, normalized, randomUUID());
    const grant = await this.storage.presignPut(key, normalized);
    const { maxBytes } = readKycStoragePolicy();
    // Fail closed on an adapter that issues a longer-lived upload grant than
    // the KYC ceiling; reporting a clamped TTL while handing out a longer
    // URL would be misleading and widen the overwrite window.
    if (grant.expiresInSeconds > KYC_URL_TTL_MAX_SECONDS) {
      throw new ApiException(
        ERROR_CODE.INTERNAL_ERROR,
        'Storage issued an upload URL beyond the KYC TTL ceiling',
        500,
      );
    }

    await this.audit.log({
      actorUserId: userId,
      entityType: 'kyc_submission',
      entityId: submissionId,
      action: 'user.kyc.document_upload_url',
      after: { documentType: type, mimeType: normalized },
    });

    return {
      submissionId,
      type,
      uploadUrl: grant.url,
      storageKey: grant.key,
      requiredHeaders: grant.requiredHeaders,
      expiresInSeconds: clampKycUrlTtl(grant.expiresInSeconds),
      maxBytes,
    };
  }

  /**
   * Owner-only confirm: HEAD-validates the object (existence/size/MIME),
   * verifies magic bytes, then binds/replaces the document row. Invalid
   * objects are deleted so no unreferenced private object lingers.
   */
  async confirmDocument(
    userId: string,
    callerRole: Role,
    submissionId: string,
    type: KycDocumentTypeValue,
    storageKey: string,
  ): Promise<KycDocumentConfirmResult> {
    const role = requireKycRole(callerRole);
    await this.requireOwnedDraft(userId, role, submissionId);

    if (!isKycKeyOwnedBy(storageKey, userId, submissionId)) {
      throw uploadRejected('Storage key is not valid for this submission');
    }

    const { maxBytes } = readKycStoragePolicy();
    const header = await this.storage.head(storageKey);
    if (!header.exists) {
      throw uploadRejected('No uploaded document found for this key - upload the file first');
    }

    let previousKey: string | null = null;
    // Never delete an object that was already the confirmed reference for
    // this submission (a failed re-confirm must not destroy valid data).
    let boundBefore = false;
    // Key eligible for best-effort cleanup when confirmation fails. Set to
    // null when the object is legitimately shared with another document row
    // (deleting it would break that confirmed document).
    let cleanupKey: string | null = storageKey;

    try {
      if (header.sizeBytes === null || !isKycDocumentSizeAccepted(header.sizeBytes, maxBytes)) {
        throw uploadRejected(`Document size is not accepted (max ${maxBytes} bytes)`);
      }
      const sizeBytes: number = header.sizeBytes;

      const declared = header.mimeType?.trim().toLowerCase() ?? null;
      if (declared !== null && !isAllowedKycMime(declared)) {
        throw uploadRejected('Uploaded document has an unsupported MIME type');
      }

      const prefix = await this.storage.readPrefix(storageKey, KYC_MAGIC_BYTES_TO_READ);
      if (prefix === null) {
        throw uploadRejected('Uploaded document could not be read - upload the file first');
      }
      const sniffed = detectMimeFromMagicBytes(prefix);
      if (sniffed === null) {
        throw uploadRejected('Uploaded file is not a supported image (magic-byte check failed)');
      }
      if (declared !== null && sniffed !== declared) {
        throw uploadRejected('Uploaded content does not match its declared MIME type');
      }
      const mimeType: KycMimeType = sniffed;
      const sha256 = await this.storage.sha256(storageKey);
      if (sha256 === null) {
        throw uploadRejected('Uploaded document could not be read - upload the file first');
      }

      const now = new Date();
      const document = await this.prisma.$transaction(async (tx) => {
        // Atomic draft claim: a submit racing with confirm wins the status
        // transition and this branch then aborts with the stale 409.
        const claimed = await tx.kycSubmission.updateMany({
          where: { id: submissionId, userId, status: 'draft' },
          data: { status: 'draft' },
        });
        if (claimed.count === 0) {
          throw new InvalidStateTransitionException('KYC submission is no longer a draft');
        }

        const existing = await tx.kycDocument.findFirst({
          where: { submissionId, type },
          select: { id: true, storageKey: true },
        });

        // One stored object backs exactly one document row. A key already
        // attached under another type would be deleted when either row is
        // replaced, silently destroying the other confirmed document.
        const shared = await tx.kycDocument.findFirst({
          where: {
            submissionId,
            storageKey,
            ...(existing !== null ? { id: { not: existing.id } } : {}),
          },
          select: { id: true },
        });
        if (shared !== null) {
          cleanupKey = null;
          throw uploadRejected(
            'This upload is already attached to another document - request a new upload URL',
          );
        }

        if (existing !== null && existing.storageKey === storageKey) {
          boundBefore = true;
        }
        if (existing !== null && existing.storageKey !== storageKey) {
          // Unlink the superseded object only when no other row references it
          // (defensive: protects any pre-existing shared-key rows).
          const previousShared = await tx.kycDocument.findFirst({
            where: {
              submissionId,
              storageKey: existing.storageKey,
              id: { not: existing.id },
            },
            select: { id: true },
          });
          if (previousShared === null) {
            previousKey = existing.storageKey;
          }
        }

        const row =
          existing === null
            ? await tx.kycDocument.create({
                data: {
                  submissionId,
                  type,
                  storageKey,
                  mimeType,
                  byteSize: sizeBytes,
                  sha256,
                  confirmedAt: now,
                },
                select: DOCUMENT_SELECT,
              })
            : await tx.kycDocument.update({
                where: { id: existing.id },
                data: { storageKey, mimeType, byteSize: sizeBytes, sha256, confirmedAt: now },
                select: DOCUMENT_SELECT,
              });

        await this.audit.log(
          {
            actorUserId: userId,
            entityType: 'kyc_submission',
            entityId: submissionId,
            action: 'user.kyc.document_confirm',
            after: {
              documentId: row.id,
              documentType: type,
              mimeType,
              sizeBytes,
            },
          },
          tx,
        );
        return row;
      });

      if (previousKey !== null) {
        await this.deleteIfUnreferenced(previousKey);
      }
      return { submissionId, document: toKycDocumentMetadata(document) };
    } catch (error) {
      if (cleanupKey !== null && !boundBefore) {
        await this.deleteIfUnreferenced(cleanupKey);
      }
      // Two same-type confirmations racing on the unique (submission,type)
      // row: the loser must surface a controlled conflict, not a 500.
      if (isUniqueConstraintError(error)) {
        throw new InvalidStateTransitionException(
          'Document was updated concurrently - request a new upload URL and confirm again',
        );
      }
      throw error;
    }
  }

  /** Moves a fully documented draft to `pending` admin review. */
  async submit(userId: string, callerRole: Role, submissionId: string): Promise<KycSubmissionView> {
    const role = requireKycRole(callerRole);
    await this.requireOwnedDraft(userId, role, submissionId);

    const confirmed = await this.prisma.kycDocument.findMany({
      where: { submissionId, confirmedAt: { not: null } },
      select: { type: true, confirmedAt: true },
    });
    const missing = missingRequiredKycDocuments(role, confirmed);
    if (missing.length > 0) {
      const fields: Record<string, string> = {};
      for (const type of missing) {
        fields[type] = 'Upload and confirm this document';
      }
      throw new ValidationException('Required KYC documents are missing', fields);
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.kycSubmission.updateMany({
        where: { id: submissionId, userId, status: 'draft' },
        data: { status: 'pending', submittedAt: now },
      });
      if (claimed.count === 0) {
        throw new InvalidStateTransitionException('KYC submission is no longer a draft');
      }
      await this.audit.log(
        {
          actorUserId: userId,
          entityType: 'kyc_submission',
          entityId: submissionId,
          action: 'user.kyc.submit',
          before: { status: 'draft' },
          after: { status: 'pending', submittedAt: now.toISOString() },
        },
        tx,
      );
      const row = await tx.kycSubmission.findFirst({
        where: { id: submissionId, userId },
        select: SUBMISSION_SELECT,
      });
      if (row === null) {
        throw new NotFoundException('KYC submission not found');
      }
      return toKycSubmissionView(row);
    });
  }

  /**
   * Best-effort object cleanup that never destroys a live reference.
   *
   * Confirmation races (same key confirmed concurrently, a unique-constraint
   * loser, or a submit winning the status transition) must not delete an
   * object another document row now owns. The reference check runs AFTER the
   * failed transaction, so it observes the committed winner.
   */
  private async deleteIfUnreferenced(storageKey: string): Promise<void> {
    try {
      const referenced = await this.prisma.kycDocument.findFirst({
        where: { storageKey },
        select: { id: true },
      });
      if (referenced !== null) {
        return;
      }
      await this.storage.delete(storageKey);
    } catch {
      // Cleanup is best-effort; never mask the original error.
    }
  }

  /** Loads the caller's own draft or throws a uniform 404 / stale 409. */
  private async requireOwnedDraft(
    userId: string,
    role: KycRoleValue,
    submissionId: string,
  ): Promise<void> {
    const submission = await this.prisma.kycSubmission.findFirst({
      where: { id: submissionId, userId },
      select: { id: true, role: true, status: true },
    });
    if (submission === null || submission.role !== role) {
      throw new NotFoundException('KYC submission not found');
    }
    if (submission.status !== 'draft') {
      throw new InvalidStateTransitionException('KYC submission is no longer a draft');
    }
  }
}
