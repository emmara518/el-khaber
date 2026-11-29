/**
 * Pure KYC preview policy for the admin console.
 *
 * Mirrors the server boundary: a document is previewable only after the
 * owner submitted the attempt, and the returned URL must be a real
 * HTTP(S) storage URL (never `local://`, `javascript:`, `data:` or any
 * other scheme that could be injected into `window.open`).
 */

/** Submitted/decided submissions only — draft documents stay private. */
export function canPreviewKycDocument(status: unknown): boolean {
  return status === 'pending' || status === 'approved' || status === 'rejected';
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * True only for https URLs, or http URLs pointing at a loopback host
 * (local S3/MinIO development). Everything else is rejected.
 */
export function isSafeKycPreviewUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4096) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === 'https:') {
    return true;
  }
  if (url.protocol === 'http:') {
    return LOCAL_HOSTS.has(url.hostname.toLowerCase());
  }
  return false;
}
