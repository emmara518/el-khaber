import { clearAccessToken, setAccessToken } from './token-store';

const FALLBACK_BASE_URL = 'http://10.0.2.2:3010/api/v1';

function getBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL;
  const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
  if ((raw === undefined || raw.trim().length === 0) && !isDev) {
    throw new Error('EXPO_PUBLIC_API_URL is not configured for this production build.');
  }
  const baseUrl = (raw ?? FALLBACK_BASE_URL).trim().replace(/\/+$/, '');
  if (!isDev && baseUrl.startsWith('http://')) {
    throw new Error('EXPO_PUBLIC_API_URL must use HTTPS in a production build.');
  }
  return baseUrl;
}

export interface WebAuthInput {
  email?: string;
  password: string;
  phone?: string;
  role?: string;
}

export interface WebAuthSession {
  accessToken: string;
  csrfToken: string;
  expiresIn: number;
  user: unknown;
}

interface WebEnvelope {
  data?: WebAuthSession;
  error?: { code: string; message: string };
}

const CSRF_COOKIE = 'khabir_csrf';
const CSRF_HEADER = 'x-khabir-csrf';
const CSRF_STORAGE_KEY = 'khabir_web_csrf';

/**
 * The server issues the SAME csrf nonce in the response body of every
 * web-session call (login / register / refresh) and in the csrf cookie.
 * A cross-origin deployment cannot rely on reading the cookie back:
 * `document.cookie` on the app origin can never see the API host's
 * host-only cookie. Persist the body token per-tab (sessionStorage) and
 * prefer it for the double-submit header; the cookie read remains as a
 * same-origin fallback.
 */
let storedCsrfToken: string | null = null;

function persistCsrfToken(token: string): void {
  storedCsrfToken = token;
  if (!isWeb()) return;
  try {
    window.sessionStorage.setItem(CSRF_STORAGE_KEY, token);
  } catch {
    // Storage may be unavailable (private mode / permissions) — the
    // in-memory token still covers this tab until it reloads.
  }
}

function restoreCsrfToken(): void {
  if (!isWeb()) return;
  try {
    const value = window.sessionStorage.getItem(CSRF_STORAGE_KEY);
    if (typeof value === 'string' && value.length > 0) {
      storedCsrfToken = value;
    }
  } catch {
    // ignore — fall back to the cookie read below
  }
}

function clearCsrfToken(): void {
  storedCsrfToken = null;
  if (!isWeb()) return;
  try {
    window.sessionStorage.removeItem(CSRF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Whether a web-session csrf nonce is known (persisted body token or a
 * readable same-origin cookie). A guarded bootstrap uses this to decide
 * whether the cookie flow may be attempted at all: with no nonce there
 * is no cookie session worth refreshing, so logged-out page loads stay
 * silent instead of spamming guaranteed-403 refresh calls.
 */
export function hasPersistedWebCsrfToken(): boolean {
  return csrfHeaderToken() !== null;
}

function csrfHeaderToken(): string | null {
  if (storedCsrfToken !== null && storedCsrfToken.length > 0) {
    return storedCsrfToken;
  }
  return readCsrfCookie();
}

// A reloaded tab must see the nonce persisted by the previous page load
// before any guarded bootstrap decision. No-op on native/SSR.
restoreCsrfToken();

function isWeb(): boolean {
  return typeof document !== 'undefined' && document !== null;
}

function readCsrfCookie(): string | null {
  if (!isWeb() || typeof document === 'undefined') {
    return null;
  }
  return (
    document.cookie
      .split(/\s*;\s*/)
      .find((entry) => entry.startsWith(`${CSRF_COOKIE}=`))
      ?.split('=')
      .slice(1)
      .join('=') ?? null
  );
}

export class WebAuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function webEnvelopeRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const csrf = csrfHeaderToken();
  const response = await fetch(`${getBaseUrl()}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(csrf !== null ? { [CSRF_HEADER]: csrf } : {}),
    },
    method,
  });
  const text = await response.text();
  let parsed: unknown = {};
  try {
    parsed = text.length > 0 ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  const envelope = parsed as WebEnvelope;
  if (response.ok) {
    if (envelope.data === undefined) {
      return undefined as unknown as T;
    }
    const data = envelope.data as WebAuthSession;
    // Every web-session response carries the SAME nonce the server stores
    // in its csrf cookie — keep it for the next double-submit header.
    if (typeof data.csrfToken === 'string' && data.csrfToken.length > 0) {
      persistCsrfToken(data.csrfToken);
    }
    return data as unknown as T;
  }
  throw new WebAuthError(
    response.status,
    envelope.error?.code ?? 'INTERNAL_ERROR',
    envelope.error?.message ?? 'Unexpected response',
  );
}

export async function webLogin(input: WebAuthInput): Promise<WebAuthSession> {
  const data = await webEnvelopeRequest<WebAuthSession>('POST', '/auth/web/session/login', input);
  setAccessToken(data.accessToken);
  return data;
}

export async function webRegister(input: WebAuthInput): Promise<WebAuthSession> {
  const data = await webEnvelopeRequest<WebAuthSession>(
    'POST',
    '/auth/web/session/register',
    input,
  );
  setAccessToken(data.accessToken);
  return data;
}

export async function webRefresh(): Promise<WebAuthSession> {
  // A reloaded tab lost the in-memory token — restore the persisted csrf
  // nonce first so the refresh call can pass the double-submit check.
  restoreCsrfToken();
  const data = await webEnvelopeRequest<WebAuthSession>('POST', '/auth/web/session/refresh');
  setAccessToken(data.accessToken);
  return data;
}

export async function webLogout(): Promise<void> {
  try {
    await webEnvelopeRequest<WebAuthSession>('POST', '/auth/web/session/logout');
  } finally {
    clearAccessToken();
    clearCsrfToken();
  }
}

export type WebAuthOutcome = 'ok' | 'auth' | 'transient';

export interface WebRefreshResult {
  outcome: WebAuthOutcome;
  data?: WebAuthSession;
}

export async function refreshWebSession(): Promise<WebRefreshResult> {
  try {
    const data = await webRefresh();
    return { data, outcome: 'ok' };
  } catch (error) {
    if (error instanceof WebAuthError && error.status >= 400 && error.status < 500) {
      await clearAccessToken();
      // The session is definitively gone; a stale nonce must not leak
      // into the next login's header.
      clearCsrfToken();
      return { outcome: 'auth' };
    }
    return { outcome: 'transient' };
  }
}

export type WebAuthPlatform = typeof isWeb;


