/**
 * Trusted storage-preview URL validation.
 *
 * A presigned GET URL is a credential. The API must only return a URL whose
 * complete origin is the storage origin configured by the server; a storage
 * adapter, proxy, or caller must never be able to redirect an Admin to an
 * arbitrary host.
 */

function originOf(value: string): string | null {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isTrustedPreviewUrl(raw: string, allowedOrigins: readonly string[]): boolean {
  const allowed = new Set(
    allowedOrigins
      .map((origin) => originOf(origin))
      .filter((origin): origin is string => origin !== null),
  );
  if (allowed.size === 0) return false;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (!allowed.has(parsed.origin)) return false;
  if (parsed.hash !== '') return false;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }
  if (decodedPath === '' || decodedPath === '/') return false;
  if (decodedPath.includes('\\')) return false;
  const segments = decodedPath.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) return false;

  // URL() normalizes dot segments before we inspect pathname. Reject the
  // original traversal form as well so `/a/../secret` cannot be accepted.
  const rawPath = /^[a-z][a-z0-9+.-]*:\/\/[^/]*(\/[^?#]*)/iu.exec(raw)?.[1];
  if (rawPath !== undefined) {
    let rawDecoded: string;
    try {
      rawDecoded = decodeURIComponent(rawPath);
    } catch {
      return false;
    }
    if (rawDecoded.includes('\\')) return false;
    if (rawDecoded.split('/').some((segment) => segment === '..' || segment === '.')) {
      return false;
    }
  }

  return true;
}
