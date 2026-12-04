/**
 * Admin web API client (P3-6 remediation).
 *
 * Admin Web App → Admin API (NestJS) → PostgreSQL. Same admin JWT
 * authority as the backend (`/admin/*`), but the browser session is now
 * server-managed:
 *
 *   - the refresh token lives only in an HttpOnly + Secure (production)
 *     cookie set by `/admin/auth/web/session/*` — never in localStorage;
 *   - the access token is kept in memory only and sent as a Bearer token;
 *   - the CSRF nonce returned by login/refresh is persisted in
 *     localStorage (it is NOT an authentication credential) so a page
 *     reload or a second tab can perform the double-submit check.
 *
 * Any legacy `khabir.admin.session` record (which contained the refresh
 * token) is purged on load.
 *
 * Contract: docs/07_API.md §27, docs/09_ADMIN.md, docs/21_UI_UX_PLAYBOOK.md §8.
 */

export interface AdminSession {
  readonly accessToken: string;
  readonly expiresAt: number;
  readonly admin: { id: string; email: string; role: string };
}

export interface AdminMfaChallenge {
  readonly mfaRequired: true;
  readonly challengeToken: string;
  readonly expiresIn: number;
}

interface AdminWebSessionPayload {
  readonly accessToken: string;
  readonly csrfToken: string;
  readonly expiresIn: number;
  readonly user: { id: string; email: string; role: string };
}

const WEB_SESSION_PATH = '/admin/auth/web/session';
const CSRF_HEADER = 'x-khabir-admin-csrf';
/** Non-secret anti-CSRF nonce only. Never stores access/refresh tokens. */
const CSRF_STORAGE_KEY = 'khabir.admin.csrf';
/** Pre-P3-6 insecure storage. Purged on load. */
const LEGACY_SESSION_KEY = 'khabir.admin.session';
/** UI signal: the server rejected the session; redirect to login. */
export const ADMIN_SESSION_EXPIRED_EVENT = 'khabir:admin-session-expired';
const LOGIN_FALLBACK_AR = '\u062a\u0639\u0630\u0631 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644';
const INVALID_RESPONSE_AR = '\u062a\u0639\u0630\u0631 \u0642\u0631\u0627\u0621\u0629 \u0627\u0633\u062a\u062c\u0627\u0628\u0629 \u0627\u0644\u062e\u0627\u062f\u0645';

export class AdminApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly messageAr: string;
  constructor(status: number, code: string, messageAr: string) {
    super(messageAr);
    this.status = status;
    this.code = code;
    this.messageAr = messageAr;
  }
}

const CODE_MESSAGES_AR: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: 'انتهت صلاحية الجلسة. سجّل الدخول من جديد',
  AUTH_INVALID: 'بيانات الدخول غير صحيحة',
  FORBIDDEN: 'لا تملك صلاحية لهذا الإجراء',
  NOT_FOUND: 'العنصر المطلوب غير موجود',
  VALIDATION_ERROR: 'تحقق من صحة البيانات المدخلة',
  CONFLICT: 'البيانات موجودة مسبقًا أو الحالة غير مطابقة',
  RATE_LIMITED: 'محاولات كثيرة. انتظر قليلًا',
  INVALID_STATE_TRANSITION: 'لا يمكن تنفيذ الإجراء في الحالة الحالية',
  INTERNAL_ERROR: 'حدث خطأ غير متوقع',
  NETWORK: 'تعذر الاتصال بالخادم. تحقق من الإنترنت',
};

function baseUrl(): string {
  const raw = process.env['NEXT_PUBLIC_API_URL'] ?? '/api/v1';
  // Accept the bare host (like .env.example) or a full base URL.
  return raw.endsWith('/api/v1') ? raw : `${raw.replace(/\/$/u, '')}/api/v1`;
}

function purgeLegacySession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_SESSION_KEY);
  } catch {
    // Storage unavailable (private mode / blocked) — nothing to purge.
  }
}

purgeLegacySession();

/** Current in-memory session. Never read from persistent storage. */
let currentSession: AdminSession | null = null;
/** Deduplicates the expiry signal across concurrent failed requests. */
let sessionExpiredNotified = false;

function readStoredCsrf(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(CSRF_STORAGE_KEY);
    return typeof value === 'string' && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

function storeCsrfToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token === null) {
      window.localStorage.removeItem(CSRF_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CSRF_STORAGE_KEY, token);
    }
  } catch {
    // Storage unavailable — the in-memory session still works until reload.
  }
}

export function loadAdminSession(): AdminSession | null {
  return currentSession;
}

/**
 * Clears the in-memory access token and the CSRF nonce. The HttpOnly
 * refresh cookie can only be cleared by the server (logout endpoint).
 */
export function clearAdminSession(): void {
  currentSession = null;
  storeCsrfToken(null);
}

/**
 * Notifies the mounted console that the server rejected the session, so
 * it can leave an unrecoverable data view and return to login.
 */
function notifySessionExpired(): void {
  if (sessionExpiredNotified) return;
  sessionExpiredNotified = true;
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED_EVENT));
  } catch {
    // Non-browser or restricted environment.
  }
}

interface ApiEnvelope<T> {
  data?: T;
  meta?: unknown;
  error?: { code: string; message: string; fields?: Record<string, string> };
}

export interface AdminListMeta {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly totalPages: number;
  readonly hasNext: boolean;
}

export interface AdminListResult<T> {
  readonly items: readonly T[];
  readonly meta: AdminListMeta;
}

/** Pre-emptive refresh window: rotate before the access token dies. */
const PROACTIVE_REFRESH_MS = 60_000;

type RefreshResult = 'rotated' | 'unauthenticated' | 'network';

/**
 * Single shared in-flight refresh. Concurrent 401s (or a proactive plus a
 * reactive refresh) MUST share one rotation: refresh rotates server-side
 * (the presented token is revoked), so two parallel rotations would look
 * like a replay and revoke the whole family.
 */
let refreshInflight: Promise<RefreshResult> | null = null;

function authRequiredError(): AdminApiError {
  return new AdminApiError(
    401,
    'AUTH_REQUIRED',
    CODE_MESSAGES_AR.AUTH_REQUIRED ?? 'حدث خطأ. حاول مجددًا',
  );
}

function networkError(): AdminApiError {
  return new AdminApiError(0, 'NETWORK', CODE_MESSAGES_AR.NETWORK ?? 'حدث خطأ. حاول مجددًا');
}

function applySession(data: AdminWebSessionPayload): AdminSession {
  const session: AdminSession = {
    accessToken: data.accessToken,
    expiresAt: Date.now() + data.expiresIn * 1000,
    admin: data.user,
  };
  currentSession = session;
  sessionExpiredNotified = false;
  storeCsrfToken(data.csrfToken);
  return session;
}

function isMfaChallenge(value: unknown): value is AdminMfaChallenge {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v['mfaRequired'] === true &&
    typeof v['challengeToken'] === 'string' &&
    v['challengeToken'].length > 0 &&
    typeof v['expiresIn'] === 'number' &&
    Number.isFinite(v['expiresIn']) &&
    v['expiresIn'] > 0
  );
}

function isWebSessionPayload(value: unknown): value is AdminWebSessionPayload {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const user = v['user'];
  return (
    typeof v['accessToken'] === 'string' &&
    v['accessToken'].length > 0 &&
    typeof v['csrfToken'] === 'string' &&
    v['csrfToken'].length > 0 &&
    typeof v['expiresIn'] === 'number' &&
    Number.isFinite(v['expiresIn']) &&
    v['expiresIn'] > 0 &&
    typeof user === 'object' &&
    user !== null &&
    typeof (user as Record<string, unknown>)['id'] === 'string' &&
    typeof (user as Record<string, unknown>)['email'] === 'string' &&
    typeof (user as Record<string, unknown>)['role'] === 'string'
  );
}

/**
 * Performs the request and returns the FULL canonical envelope
 * (`{ data, meta }`). The API returns list metadata at the top level
 * alongside the data array, so list callers need both.
 *
 * The access token lives in memory. If it is missing or about to expire,
 * the HttpOnly refresh cookie is rotated first. A reactive 401 triggers
 * exactly one silent refresh and one retry; then the canonical session
 * error surfaces so the UI redirects to login.
 */
async function requestEnvelope<T>(
  method: string,
  path: string,
  body?: unknown,
  retried = false,
): Promise<{ data: T; meta: AdminListMeta | undefined }> {
  // Auth endpoints authenticate via body credentials or the HttpOnly
  // cookie — never attach a (possibly expired) bearer there.
  const isAuthEndpoint = path.startsWith('/admin/auth/');
  let session = currentSession;

  if (!isAuthEndpoint) {
    if (session === null || session.expiresAt - Date.now() < PROACTIVE_REFRESH_MS) {
      const result = await tryRefresh();
      if (result === 'network') throw networkError();
      if (result === 'unauthenticated') throw authRequiredError();
      session = currentSession;
    }
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session !== null && !isAuthEndpoint) {
    headers['Authorization'] = `Bearer ${session.accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers,
      credentials: 'include',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    // Network failure — normalized, user-safe (RULE 3: no fallback).
    throw networkError();
  }

  const text = await res.text();
  // A non-JSON response (proxy error page, truncated body, HTML 502) must
  // surface as a typed Arabic error — never an unhandled SyntaxError.
  let parsed: ApiEnvelope<T>;
  try {
    parsed = text.length > 0 ? (JSON.parse(text) as ApiEnvelope<T>) : {};
  } catch {
    if (res.status === 401 && !isAuthEndpoint) {
      clearAdminSession();
      notifySessionExpired();
    }
    throw new AdminApiError(
      res.ok ? 502 : res.status,
      'INVALID_RESPONSE',
      'تعذر قراءة استجابة الخادم. حاول مجددًا',
    );
  }

  if (!res.ok || parsed.error !== undefined) {
    const err = parsed.error ?? { code: 'INTERNAL_ERROR', message: '' };
    if (!retried && res.status === 401 && !isAuthEndpoint) {
      const result = await tryRefresh();
      if (result === 'rotated') {
        return requestEnvelope<T>(method, path, body, true);
      }
      if (result === 'network') throw networkError();
    }
    const messageAr = CODE_MESSAGES_AR[err.code] ?? 'حدث خطأ. حاول مجددًا';
    if (res.status === 401 && !isAuthEndpoint) {
      clearAdminSession();
      notifySessionExpired();
    }
    throw new AdminApiError(res.status, err.code, messageAr);
  }

  return { data: parsed.data as T, meta: parsed.meta as AdminListMeta | undefined };
}

/** Attempts one silent refresh; returns the typed outcome. */
async function tryRefresh(): Promise<RefreshResult> {
  if (refreshInflight !== null) return refreshInflight;
  const pending = withRefreshLock(doRefresh);
  refreshInflight = pending;
  try {
    return await pending;
  } finally {
    if (refreshInflight === pending) refreshInflight = null;
  }
}

/**
 * Browsers with the Web Locks API serialise refresh across tabs. Without
 * this, two tabs opening together could present the same refresh cookie
 * concurrently; the server treats the loser as a replay and revokes the
 * whole family. With the lock, the second tab waits and then sends the
 * cookie value the first rotation already wrote to the shared jar.
 */
async function withRefreshLock(run: () => Promise<RefreshResult>): Promise<RefreshResult> {
  const locks =
    typeof navigator !== 'undefined' && 'locks' in navigator
      ? (navigator.locks as LockManager | undefined)
      : undefined;
  if (locks !== undefined && typeof locks.request === 'function') {
    const result = await locks.request('khabir:admin-session-refresh', run);
    return result as RefreshResult;
  }
  return run();
}

async function doRefresh(): Promise<RefreshResult> {
  const csrf = readStoredCsrf();
  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${WEB_SESSION_PATH}/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf !== null ? { [CSRF_HEADER]: csrf } : {}),
      },
    });
  } catch {
    return 'network';
  }

  if (!res.ok) {
    clearAdminSession();
    notifySessionExpired();
    return 'unauthenticated';
  }

  let parsed: ApiEnvelope<AdminWebSessionPayload>;
  try {
    parsed = (await res.json()) as ApiEnvelope<AdminWebSessionPayload>;
  } catch {
    clearAdminSession();
    notifySessionExpired();
    return 'unauthenticated';
  }
  if (!isWebSessionPayload(parsed.data)) {
    clearAdminSession();
    notifySessionExpired();
    return 'unauthenticated';
  }
  applySession(parsed.data);
  return 'rotated';
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await requestEnvelope<T>(method, path, body)).data;
}

export const AdminApi = {
  login: async (
    email: string,
    password: string,
  ): Promise<AdminSession | AdminMfaChallenge> => {
    const data = await request<unknown>('POST', `${WEB_SESSION_PATH}/login`, {
      email,
      password,
    });
    if (isMfaChallenge(data)) {
      return data;
    }
    if (!isWebSessionPayload(data)) {
      throw new AdminApiError(502, 'INVALID_RESPONSE', INVALID_RESPONSE_AR);
    }
    return applySession(data);
  },

  verifyMfa: async (challengeToken: string, code: string): Promise<AdminSession> => {
    const data = await request<unknown>('POST', `${WEB_SESSION_PATH}/mfa/verify`, {
      challengeToken,
      code,
    });
    if (!isWebSessionPayload(data)) {
      throw new AdminApiError(502, 'INVALID_RESPONSE', INVALID_RESPONSE_AR);
    }
    return applySession(data);
  },

  /**
   * Restores a browser session from the HttpOnly refresh cookie (page
   * reload / new tab). Returns null when no valid session exists.
   */
  restoreSession: async (): Promise<AdminSession | null> => {
    if (currentSession !== null && currentSession.expiresAt > Date.now()) {
      return currentSession;
    }
    // Without the double-submit nonce the refresh endpoint would reject
    // us anyway; do not send a request that cannot succeed.
    if (readStoredCsrf() === null) return null;
    const result = await tryRefresh();
    if (result === 'rotated') return currentSession;
    return null;
  },

  refresh: async (): Promise<boolean> => (await tryRefresh()) === 'rotated',

  logout: async (): Promise<void> => {
    const csrf = readStoredCsrf();
    try {
      // Attempt authoritative server revocation first. The caller is
      // redirected even if this fails, so local state must not remain
      // usable after the UI reports a sign-out.
      await fetch(`${baseUrl()}${WEB_SESSION_PATH}/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf !== null ? { [CSRF_HEADER]: csrf } : {}),
        },
      });
    } catch {
      // Local logout is still mandatory; the HttpOnly cookie can only be
      // cleared by the server on a later authenticated request.
    } finally {
      clearAdminSession();
    }
  },

  request,
  list: async <T>(path: string): Promise<AdminListResult<T>> => {
    const { data, meta } = await requestEnvelope<T[]>('GET', path);
    return {
      items: data,
      meta: meta ?? {
        page: 1,
        limit: data.length,
        total: data.length,
        totalPages: 1,
        hasNext: false,
      },
    };
  },
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
  LOGIN_FALLBACK_AR,
};
