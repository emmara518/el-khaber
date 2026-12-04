/**
 * Local KYC domain types + Arabic presentation copy.
 *
 * Deliberately module-local: the mobile app does not import shared KYC
 * contracts. Everything here mirrors the live `/kyc/*` payloads that the
 * owning-user endpoints return (storage keys and signed URLs never reach
 * these types, because the server never sends them).
 */

export const KYC_ROLES = ['technician', 'merchant'] as const;

export type KycRole = (typeof KYC_ROLES)[number];

export const KYC_DOCUMENT_TYPES = [
  'national_id_front',
  'national_id_back',
  'selfie',
  'commercial_register',
] as const;

export type KycDocumentType = (typeof KYC_DOCUMENT_TYPES)[number];

export const KYC_STATUSES = ['draft', 'pending', 'approved', 'rejected'] as const;

export type KycStatus = (typeof KYC_STATUSES)[number];

/** Server allowlist for KYC document MIME types. */
export const KYC_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type KycMimeType = (typeof KYC_ALLOWED_MIME_TYPES)[number];

/** Mirrors the server ceiling (kyc.config.ts) for a friendly pre-check only. */
export const KYC_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export interface KycDocumentMeta {
  readonly id: string;
  readonly type: KycDocumentType;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly confirmedAt: string | null;
  readonly createdAt: string;
}

export interface KycSubmission {
  readonly id: string;
  readonly role: KycRole;
  readonly status: KycStatus;
  readonly version: number;
  readonly submittedAt: string | null;
  readonly reviewedAt: string | null;
  readonly rejectionReason: string | null;
  readonly documents: ReadonlyArray<KycDocumentMeta>;
}

export interface KycStatusSnapshot {
  readonly submission: KycSubmission | null;
  readonly requiredDocuments: ReadonlyArray<KycDocumentType>;
  readonly missingDocuments: ReadonlyArray<KycDocumentType>;
}

export interface KycUploadGrant {
  readonly uploadUrl: string;
  readonly storageKey: string;
  readonly requiredHeaders: Record<string, string>;
  readonly maxBytes: number;
  readonly expiresInSeconds: number;
  readonly mimeType: KycMimeType;
}

/** A locally picked image, before any server round-trip. */
export interface KycPickedImage {
  readonly uri: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number | null;
}

export interface KycDocumentCopy {
  readonly titleAr: string;
  readonly shortLabelAr: string;
  readonly hintAr: string;
}

export const KYC_DOCUMENT_COPY: Record<KycDocumentType, KycDocumentCopy> = {
  national_id_front: {
    titleAr: 'بطاقة الرقم القومي — الوجه الأمامي',
    shortLabelAr: 'الوجه الأمامي للبطاقة',
    hintAr: 'صورة كاملة وواضحة للبطاقة دون قص أو انعكاس ضوء.',
  },
  national_id_back: {
    titleAr: 'بطاقة الرقم القومي — الوجه الخلفي',
    shortLabelAr: 'الوجه الخلفي للبطاقة',
    hintAr: 'تأكد من ظهور جميع البيانات والرقم القومي بوضوح.',
  },
  selfie: {
    titleAr: 'صورة شخصية (سيلفي)',
    shortLabelAr: 'صورة شخصية',
    hintAr: 'صورة حديثة لوجهك بإضاءة جيدة ودون نظارة شمسية.',
  },
  commercial_register: {
    titleAr: 'السجل التجاري',
    shortLabelAr: 'السجل التجاري',
    hintAr: 'صورة سارية تُظهر اسم النشاط ورقم السجل التجاري.',
  },
};

export function isKycDocumentType(value: string): value is KycDocumentType {
  return (KYC_DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function isKycStatus(value: string): value is KycStatus {
  return (KYC_STATUSES as readonly string[]).includes(value);
}

/**
 * Normalize a picked image MIME type to the server allowlist.
 * Returns null when the format is not uploadable (e.g. HEIC), so the UI
 * can ask for JPG/PNG/WebP instead of failing after the PUT.
 */
export function normalizeKycMime(mimeType: string | null | undefined): KycMimeType | null {
  const normalized = (mimeType ?? '').trim().toLowerCase();
  // Missing metadata is common on picker assets; jpeg is the safe default
  // because the server still enforces declared MIME + magic bytes.
  const candidate =
    normalized.length === 0
      ? 'image/jpeg'
      : normalized === 'image/jpg' || normalized === 'image/pjpeg'
        ? 'image/jpeg'
        : normalized;
  return (KYC_ALLOWED_MIME_TYPES as readonly string[]).includes(candidate)
    ? (candidate as KycMimeType)
    : null;
}

export const KYC_UNSUPPORTED_IMAGE_AR =
  'صيغة الصورة غير مدعومة. اختر صورة بصيغة JPG أو PNG أو WebP.';

/** Client-side pre-check only — the server enforces the real limit. */
export function kycPhotoSizeErrorAr(sizeBytes: number | null): string | null {
  if (sizeBytes === null) return null;
  return sizeBytes > KYC_MAX_DOCUMENT_BYTES
    ? 'حجم المستند أكبر من ١٠ ميجابايت. اختر صورة أصغر.'
    : null;
}

export function kycDocumentTitle(type: KycDocumentType): string {
  return KYC_DOCUMENT_COPY[type].titleAr;
}

export function kycRoleTitleAr(role: KycRole): string {
  return role === 'technician' ? 'حساب الفني' : 'حساب المتجر';
}
