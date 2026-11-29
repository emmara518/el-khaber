/**
 * Pure KYC validation helpers. No I/O, no framework dependencies.
 *
 * Policy:
 * - MIME allowlist: image/jpeg | image/png | image/webp only.
 * - Max size: 10 MB (see kyc.config.ts).
 * - Magic-byte sniffing on confirm (the stored Content-Type is NOT
 *   trusted on its own) — shared with the proof helpers.
 * - Storage keys are server-generated under
 *   `kyc/{userId}/{submissionId}/{uuid}.{ext}`. Any client-supplied key
 *   that does not match the caller's own prefix is rejected (anti
 *   URL-injection).
 * - Required document sets are role-specific and enforced on submit.
 */

import { detectMimeFromMagicBytes } from './proof-validation';

export const KYC_KEY_PREFIX = 'kyc/';

export const KYC_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type KycMimeType = (typeof KYC_ALLOWED_MIME_TYPES)[number];

export const KYC_ROLES = ['technician', 'merchant'] as const;

export type KycRoleValue = (typeof KYC_ROLES)[number];

export const KYC_DOCUMENT_TYPES = [
  'national_id_front',
  'national_id_back',
  'selfie',
  'commercial_register',
] as const;

export type KycDocumentTypeValue = (typeof KYC_DOCUMENT_TYPES)[number];

/** Documents that MUST be confirmed before a submission can be sent. */
export const KYC_REQUIRED_DOCUMENTS: Record<KycRoleValue, readonly KycDocumentTypeValue[]> = {
  technician: ['national_id_front', 'national_id_back', 'selfie'],
  merchant: ['national_id_front', 'national_id_back', 'commercial_register'],
};

const MIME_TO_EXTENSION: Record<KycMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KYC_KEY_PATTERN =
  /^kyc\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

export function isKycRole(value: string): value is KycRoleValue {
  return (KYC_ROLES as readonly string[]).includes(value);
}

export function isKycDocumentType(value: string): value is KycDocumentTypeValue {
  return (KYC_DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function isAllowedKycMime(mime: string): mime is KycMimeType {
  return (KYC_ALLOWED_MIME_TYPES as readonly string[]).includes(mime.toLowerCase());
}

export function extensionForKycMime(mime: KycMimeType): string {
  return MIME_TO_EXTENSION[mime];
}

export function isValidKycUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/**
 * Server-generated storage key. `uuid` MUST be a fresh random UUID per
 * upload grant (prevents key guessing + overwrites).
 */
export function buildKycStorageKey(
  userId: string,
  submissionId: string,
  mimeType: KycMimeType,
  uuid: string,
): string {
  if (!isValidKycUuid(uuid)) {
    throw new Error('buildKycStorageKey requires a valid UUID');
  }
  return `${KYC_KEY_PREFIX}${userId}/${submissionId}/${uuid}.${extensionForKycMime(mimeType)}`;
}

/** Expected key prefix binding a key to one (owner, submission) pair. */
export function expectedKycKeyPrefixFor(userId: string, submissionId: string): string {
  return `${KYC_KEY_PREFIX}${userId}/${submissionId}/`;
}

/**
 * Shape/domain check for a stored KYC object key. Rejects absolute URLs,
 * schemes, backslashes, `..` traversal segments, and anything that is not
 * a generated `kyc/{userId}/{submissionId}/{uuid}.{ext}` key. Used as a
 * defence-in-depth boundary before any storage read/presign, so a
 * mis-bound or poisoned database row can never resolve to a foreign key.
 */
export function isKycStorageKey(key: string): boolean {
  if (key.length === 0 || key.length > 512) {
    return false;
  }
  if (key.includes('://') || key.includes('\\') || key.split('/').includes('..')) {
    return false;
  }
  return KYC_KEY_PATTERN.test(key);
}

/**
 * Ownership/prefix check for a CLIENT-SUPPLIED key on confirm. Rejects:
 * - anything that is not under the caller's own submission prefix
 *   (kills arbitrary URL / foreign-key injection),
 * - absolute URLs, schemes, backslashes, `..` traversal segments,
 * - keys that do not match the generated shape (uuid + allowlisted ext).
 */
export function isKycKeyOwnedBy(key: string, userId: string, submissionId: string): boolean {
  if (!key.startsWith(expectedKycKeyPrefixFor(userId, submissionId))) {
    return false;
  }
  return isKycStorageKey(key);
}

export function isKycDocumentSizeAccepted(sizeBytes: number, maxBytes: number): boolean {
  return Number.isInteger(sizeBytes) && sizeBytes > 0 && sizeBytes <= maxBytes;
}

/** Documents (by type) that are still missing/unconfirmed for a role. */
export function missingRequiredKycDocuments(
  role: KycRoleValue,
  documents: ReadonlyArray<{ type: string; confirmedAt: Date | string | null }>,
): KycDocumentTypeValue[] {
  const confirmed = new Set(
    documents.filter((document) => document.confirmedAt !== null).map((document) => document.type),
  );
  return KYC_REQUIRED_DOCUMENTS[role].filter((type) => !confirmed.has(type));
}

export function requiredKycDocuments(role: KycRoleValue): readonly KycDocumentTypeValue[] {
  return KYC_REQUIRED_DOCUMENTS[role];
}

export { detectMimeFromMagicBytes };
