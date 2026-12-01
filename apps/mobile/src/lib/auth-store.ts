/**
 * Auth store. Role-aware session state for the mobile app.
 * On web the refresh token lives only inside an HttpOnly cookie; native
 * still uses the existing SecureStore-based durable session.
 */

import { create } from 'zustand';

import {
  getApi,
  setSessionLostHandler,
} from './api-client';
import {
  clearStoredSession,
  loadStoredSession,
  storeSession,
} from './secure-store';
import {
  clearAccessToken,
  setAccessToken,
} from './token-store';
import { NETWORK_ERROR_AR } from './api-error';
import { webLogout } from './web-session-client';

import type {
  AuthSessionDto,
  AuthUserDto,
  Role,
} from '@khabir/shared-types';

export interface AuthState {
  status: 'unknown' | 'anonymous' | 'pendingVerification' | 'authenticated';
  connection: 'online' | 'offline';
  user: AuthUserDto | null;
  expiresAt: number | null;
  pendingEmail: string | null;
  error: string | null;
  bootstrap: () => Promise<void>;
  login: (input: { phone?: string; email?: string; password: string }) => Promise<void>;
  register: (input: {
    role: Role;
    phone?: string;
    email?: string;
    password: string;
  }) => Promise<void>;
  resendVerification: (email?: string) => Promise<void>;
  logout: () => Promise<void>;
  handleSessionLost: () => Promise<void>;
  clearError: () => void;
}

const isWeb = typeof document !== 'undefined' && document !== null && 'cookie' in document;

/**
 * Web session persistence (F-2): the web platform uses the SAME
 * body-token endpoints as native (`/auth/login`, `/auth/refresh`) and
 * persists the refresh token through `secure-store`, whose web fallback
 * is `window.sessionStorage` (reload-scoped, never durable storage).
 *
 * The web-session COOKIE flow (`/auth/web/session/*`) cannot restore a
 * session in the split-origin deployment: the client
 * (el-khabir.vercel.app) and API (khabir-api.vercel.app) are different
 * sites — `vercel.app` is a public suffix — so the server's
 * SameSite=Lax session/csrf cookies are never attached to the
 * cross-origin refresh call (verified in a real browser: the refresh
 * POST carries no cookie header and answers 403 WEB_CSRF_MISMATCH).
 * The cookie flow therefore only remains as a best-effort cleanup on
 * logout (`webLogout`), and becomes usable again if the API moves to
 * `SameSite=None` — the client already sends the csrf nonce from the
 * persisted body token for that case.
 */

/** Pending email signup is NOT an authenticated session. */
export function isPendingSignupUser(user: AuthUserDto | null | undefined): boolean {
  return user !== null && user !== undefined && user.status === 'pending' && !user.emailVerified;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'unknown',
  connection: 'online',
  user: null,
  expiresAt: null,
  pendingEmail: null,
  error: null,

  async bootstrap(): Promise<void> {
    // Unified web/native restore (F-2): the durable session lives in
    // secure-store (sessionStorage fallback on web). With no stored
    // session this is anonymous WITHOUT any network call — logged-out
    // page loads must never spam the refresh endpoint.
    const stored = await loadStoredSession();
    if (stored === null) {
      set({ status: 'anonymous', connection: 'online', user: null, expiresAt: null });
      return;
    }

    // Route through the client's single-flight refresh so the bootstrap
    // and every concurrent 401 share exactly ONE rotation. Two parallel
    // rotations race: the server correctly rejects the second use of
    // the presented token (401) and the restored session would be lost.
    const result = await getApi().refreshSession();
    if (result.outcome === 'ok' && result.data !== undefined) {
      const data = result.data;
      const user = data.user as AuthUserDto;
      if (isPendingSignupUser(user)) {
        await clearStoredSession();
        clearAccessToken();
        set({
          status: 'pendingVerification',
          connection: 'online',
          user,
          expiresAt: null,
          pendingEmail: user.email,
          error: null,
        });
        return;
      }
      set({
        status: 'authenticated',
        connection: 'online',
        user,
        expiresAt: Date.now() + data.expiresIn * 1000,
        pendingEmail: null,
        error: null,
      });
      return;
    }

    if (result.outcome === 'auth') {
      // Definitive rejection: the durable session is already cleared by the
      // client. Only here may bootstrap drop the user to anonymous.
      await clearStoredSession();
      clearAccessToken();
      set({ status: 'anonymous', connection: 'online', user: null, expiresAt: null });
      return;
    }

    // Transient failure (offline/timeout/5xx): KEEP the stored session and
    // expose a retryable connection state. The Splash route offers retry.
    clearAccessToken();
    set({
      status: 'unknown',
      connection: 'offline',
      user: null,
      expiresAt: null,
      error: NETWORK_ERROR_AR,
    });
  },

  async login(input): Promise<void> {
    set({ error: null });
    try {
      const res = await getApi().unauthenticatedRequest<{ data: AuthSessionDto }>(
        'POST',
        '/auth/login',
        input,
      );
      const data = res.data;
      if (isPendingSignupUser(data.user)) {
        clearAccessToken();
        set({
          status: 'pendingVerification',
          connection: 'online',
          user: data.user,
          expiresAt: null,
          pendingEmail: data.user.email,
        });
        return;
      }
      setAccessToken(data.accessToken);
      // Persists the refresh token (sessionStorage fallback on web) so a
      // reload can restore the session through bootstrap().
      await storeSession({ refreshToken: data.refreshToken, user: data.user });
      set({
        status: 'authenticated',
        connection: 'online',
        user: data.user,
        expiresAt: Date.now() + data.expiresIn * 1000,
        pendingEmail: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      if (get().status === 'pendingVerification') {
        set({ error: message });
      } else {
        set({ error: message, status: 'anonymous', user: null, expiresAt: null });
      }
      throw err;
    }
  },

  async register(input): Promise<void> {
    set({ error: null });
    try {
      const res = await getApi().unauthenticatedRequest<{ data: AuthSessionDto }>(
        'POST',
        '/auth/register',
        input,
      );
      const data = res.data;
      if (isPendingSignupUser(data.user)) {
        clearAccessToken();
        set({
          status: 'pendingVerification',
          connection: 'online',
          user: data.user,
          expiresAt: null,
          pendingEmail: data.user.email,
        });
        return;
      }
      setAccessToken(data.accessToken);
      await storeSession({ refreshToken: data.refreshToken, user: data.user });
      set({
        status: 'authenticated',
        connection: 'online',
        user: data.user,
        expiresAt: Date.now() + data.expiresIn * 1000,
        pendingEmail: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      set({ error: message, status: 'anonymous', user: null, expiresAt: null });
      throw err;
    }
  },

  async resendVerification(email?: string): Promise<void> {
    const target = (email ?? get().pendingEmail ?? get().user?.email ?? '').trim();
    if (target.length === 0) {
      throw new Error('البريد الإلكتروني مطلوب لإعادة إرسال رابط التحقق');
    }
    set({ error: null });
    try {
      await getApi().unauthenticatedRequest('POST', '/auth/resend-verification', {
        email: target,
      });
      set({ pendingEmail: target });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر إرسال رابط التحقق';
      set({ error: message });
      throw err;
    }
  },

  async logout(): Promise<void> {
    // Revoke the persisted session (body-token logout), then clear every
    // local credential. Best-effort web cookie cleanup runs alongside so
    // a legacy cookie session cannot outlive the stored session.
    const stored = await loadStoredSession();
    if (stored !== null) {
      try {
        await getApi().unauthenticatedRequest('POST', '/auth/logout', {
          refreshToken: stored.refreshToken,
        });
      } catch {
        // Logout must always clear local state, even if the server call fails.
      }
    }
    if (isWeb) {
      try {
        await webLogout();
      } catch {
        // The HTTP cookie logout may fail; local state is still cleared.
      }
    }
    await clearStoredSession();
    clearAccessToken();
    set({ status: 'anonymous', connection: 'online', user: null, expiresAt: null, error: null });
  },

  async handleSessionLost(): Promise<void> {
    // Idempotent (WP-1A): when the session is already dropped, a burst of
    // concurrent 401s must not re-fire logout requests.
    if (get().status === 'anonymous' && get().user === null) {
      return;
    }
    if (isWeb) {
      try {
        await webLogout();
        clearAccessToken();
      } catch {
        // The HTTP logout may fail; local state is still reset below.
      }
    }
    await clearStoredSession();
    clearAccessToken();
    set({ status: 'anonymous', connection: 'online', user: null, expiresAt: null, error: null });
  },

  clearError(): void {
    set({ error: null });
  },
}));

setSessionLostHandler(() => {
  void useAuthStore.getState().handleSessionLost();
});

