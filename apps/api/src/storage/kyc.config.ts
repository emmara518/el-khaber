/**
 * KYC document storage policy (module-local).
 *
 * KYC identity documents reuse the existing PRIVATE StoragePort used for
 * payment proofs (`payment-proofs/*` bucket): no public ACL, no public
 * URLs, presigned PUT for upload and short-lived presigned GET for admin
 * review only. Only the domain policy (size ceiling, URL lifetime) is
 * specific to KYC, so it stays self-contained here.
 *
 * Hard limits (not overridable):
 * - a KYC document may never exceed 10 MB,
 * - a presigned review URL may never outlive 300 seconds.
 */

export const KYC_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const KYC_URL_TTL_MAX_SECONDS = 300;
export const KYC_MAGIC_BYTES_TO_READ = 12;

/** Effective KYC document policy enforced by upload-url/confirm. */
export interface KycStoragePolicy {
  readonly maxBytes: number;
  readonly urlTtlMaxSeconds: number;
}

export function readKycStoragePolicy(): KycStoragePolicy {
  return {
    maxBytes: KYC_DOCUMENT_MAX_BYTES,
    urlTtlMaxSeconds: KYC_URL_TTL_MAX_SECONDS,
  };
}

/** Clamps an adapter-issued TTL to the KYC review-URL ceiling. */
export function clampKycUrlTtl(expiresInSeconds: number): number {
  return Math.min(expiresInSeconds, KYC_URL_TTL_MAX_SECONDS);
}
