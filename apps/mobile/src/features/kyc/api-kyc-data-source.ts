/**
 * Real KYC API adapter (owning technician / merchant).
 *
 * Mirrors the live contract exactly:
 *   GET  /kyc/status
 *   POST /kyc/submissions                       (reuse active or new draft)
 *   POST /kyc/submissions/:id/documents/upload-url
 *   PUT  <presigned uploadUrl>                  (raw bytes, no FormData)
 *   POST /kyc/submissions/:id/documents/confirm
 *   POST /kyc/submissions/:id/submit
 *
 * Every mutation response is only a trigger for the caller to re-read
 * GET /kyc/status — this adapter never fabricates a success state.
 * The local storage adapter issues non-routable `local://` upload URLs;
 * those are refused explicitly instead of silently failing.
 */

import * as FileSystem from 'expo-file-system';

import { getApi } from '../../lib/api-client';
import { toUserMessage } from '../../lib/api-error';

import {
  isKycDocumentType,
  isKycStatus,
  normalizeKycMime,
  type KycDocumentMeta,
  type KycDocumentType,
  type KycMimeType,
  type KycPickedImage,
  type KycStatusSnapshot,
  type KycSubmission,
  type KycUploadGrant,
} from './kyc-types';

interface KycDocumentDto {
  readonly id: string;
  readonly type: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly confirmedAt: string | null;
  readonly createdAt: string;
}

interface KycSubmissionDto {
  readonly id: string;
  readonly role: string;
  readonly status: string;
  readonly version: number;
  readonly submittedAt: string | null;
  readonly reviewedAt: string | null;
  readonly rejectionReason: string | null;
  readonly documents: ReadonlyArray<KycDocumentDto>;
}

interface KycStatusDto {
  readonly submission: KycSubmissionDto | null;
  readonly requiredDocuments: ReadonlyArray<string>;
  readonly missingDocuments: ReadonlyArray<string>;
}

interface KycCreateSubmissionDto {
  readonly submission: KycSubmissionDto;
  readonly created: boolean;
}

interface KycDocumentUploadGrantDto {
  readonly submissionId: string;
  readonly type: string;
  readonly uploadUrl: string;
  readonly storageKey: string;
  readonly requiredHeaders: Record<string, string>;
  readonly expiresInSeconds: number;
  readonly maxBytes: number;
}

interface KycDocumentConfirmDto {
  readonly submissionId: string;
  readonly document: KycDocumentDto;
}

const LOCAL_UPLOAD_SCHEME = 'local://';
const LOCAL_UPLOAD_BLOCKED_AR =
  'رفع المستندات غير متاح في بيئة التطوير المحلية. يعمل الرفع مع خادم مهيأ للتخزين السحابي.';

const DOCUMENT_FALLBACK_AR = 'تعذر تحميل مستندات التحقق. حاول مجددًا';

function mapDocument(dto: KycDocumentDto): KycDocumentMeta | null {
  if (!isKycDocumentType(dto.type)) return null;
  return {
    id: dto.id,
    type: dto.type,
    mimeType: dto.mimeType,
    byteSize: dto.byteSize,
    confirmedAt: dto.confirmedAt,
    createdAt: dto.createdAt,
  };
}

function mapSubmission(dto: KycSubmissionDto): KycSubmission {
  const documents: KycDocumentMeta[] = [];
  for (const documentDto of dto.documents) {
    const document = mapDocument(documentDto);
    if (document !== null) documents.push(document);
  }
  return {
    id: dto.id,
    role: dto.role === 'merchant' ? 'merchant' : 'technician',
    // Unknown future states stay read-only instead of unlocking edits.
    status: isKycStatus(dto.status) ? dto.status : 'pending',
    version: dto.version,
    submittedAt: dto.submittedAt,
    reviewedAt: dto.reviewedAt,
    rejectionReason: dto.rejectionReason,
    documents,
  };
}

function mapDocumentTypes(values: ReadonlyArray<string>): KycDocumentType[] {
  const types: KycDocumentType[] = [];
  for (const value of values) {
    if (isKycDocumentType(value) && !types.includes(value)) types.push(value);
  }
  return types;
}

function requireUploadMime(mimeType: string | null): KycMimeType {
  const normalized = normalizeKycMime(mimeType);
  if (normalized === null) {
    throw new Error('صيغة الصورة غير مدعومة. اختر صورة بصيغة JPG أو PNG أو WebP.');
  }
  return normalized;
}

export interface KycDataSource {
  getStatus(): Promise<KycStatusSnapshot>;
  createOrReuseDraft(): Promise<KycSubmission>;
  requestUploadUrl(input: {
    submissionId: string;
    type: KycDocumentType;
    mimeType: string;
  }): Promise<KycUploadGrant>;
  putDocumentBytes(input: { grant: KycUploadGrant; photo: KycPickedImage }): Promise<void>;
  confirmDocument(input: {
    submissionId: string;
    type: KycDocumentType;
    storageKey: string;
  }): Promise<KycDocumentMeta>;
  submitSubmission(input: { submissionId: string }): Promise<KycSubmission>;
}

export class ApiKycDataSource implements KycDataSource {
  async getStatus(): Promise<KycStatusSnapshot> {
    try {
      const res = await getApi().request<KycStatusDto>('GET', '/kyc/status');
      return {
        submission: res.data.submission === null ? null : mapSubmission(res.data.submission),
        requiredDocuments: mapDocumentTypes(res.data.requiredDocuments),
        missingDocuments: mapDocumentTypes(res.data.missingDocuments),
      };
    } catch (err: unknown) {
      throw new Error(
        toUserMessage(err, 'تعذر تحميل حالة التحقق. تحقق من الاتصال وحاول مجددًا'),
      );
    }
  }

  async createOrReuseDraft(): Promise<KycSubmission> {
    try {
      const res = await getApi().request<KycCreateSubmissionDto>('POST', '/kyc/submissions');
      return mapSubmission(res.data.submission);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, 'تعذر بدء التحقق. تحقق من الاتصال وحاول مجددًا'));
    }
  }

  async requestUploadUrl(input: {
    submissionId: string;
    type: KycDocumentType;
    mimeType: string;
  }): Promise<KycUploadGrant> {
    try {
      const mimeType = requireUploadMime(input.mimeType);
      const res = await getApi().request<KycDocumentUploadGrantDto>(
        'POST',
        `/kyc/submissions/${encodeURIComponent(input.submissionId)}/documents/upload-url`,
        { type: input.type, mime_type: mimeType },
      );
      return {
        uploadUrl: res.data.uploadUrl,
        storageKey: res.data.storageKey,
        requiredHeaders: res.data.requiredHeaders ?? {},
        maxBytes: res.data.maxBytes,
        expiresInSeconds: res.data.expiresInSeconds,
        mimeType,
      };
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, 'تعذر تجهيز رفع المستند. تحقق من الاتصال وحاول مجددًا'));
    }
  }

  /**
   * Raw binary PUT to the presigned URL (expo-file-system — FormData would
   * break the signed Content-Type).
   */
  async putDocumentBytes(input: { grant: KycUploadGrant; photo: KycPickedImage }): Promise<void> {
    if (input.grant.uploadUrl.startsWith(LOCAL_UPLOAD_SCHEME)) {
      throw new Error(LOCAL_UPLOAD_BLOCKED_AR);
    }
    if (input.photo.sizeBytes !== null && input.photo.sizeBytes > input.grant.maxBytes) {
      throw new Error('حجم المستند أكبر من الحد المسموح. اختر صورة أصغر.');
    }
    try {
      const result = await FileSystem.uploadAsync(input.grant.uploadUrl, input.photo.uri, {
        httpMethod: 'PUT',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: {
          ...input.grant.requiredHeaders,
          'Content-Type': input.grant.mimeType,
        },
      });
      if (result.status < 200 || result.status >= 300) {
        throw new Error('PUT_REJECTED');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message === LOCAL_UPLOAD_BLOCKED_AR) {
        throw err;
      }
      if (err instanceof Error && err.message.startsWith('حجم المستند')) {
        throw err;
      }
      // Never surface transport/storage internals (English SDK text) to the user.
      throw new Error('تعذر رفع المستند. تحقق من الاتصال وحاول مجددًا');
    }
  }

  async confirmDocument(input: {
    submissionId: string;
    type: KycDocumentType;
    storageKey: string;
  }): Promise<KycDocumentMeta> {
    try {
      const res = await getApi().request<KycDocumentConfirmDto>(
        'POST',
        `/kyc/submissions/${encodeURIComponent(input.submissionId)}/documents/confirm`,
        { type: input.type, storage_key: input.storageKey },
      );
      const document = mapDocument(res.data.document);
      if (document === null) {
        throw new Error(DOCUMENT_FALLBACK_AR);
      }
      return document;
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, 'تعذر تأكيد المستند. تحقق من الصورة وحاول مجددًا'));
    }
  }

  async submitSubmission(input: { submissionId: string }): Promise<KycSubmission> {
    try {
      const res = await getApi().request<KycSubmissionDto>(
        'POST',
        `/kyc/submissions/${encodeURIComponent(input.submissionId)}/submit`,
      );
      return mapSubmission(res.data);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, 'تعذر إرسال المستندات للمراجعة. حاول مجددًا'));
    }
  }
}
