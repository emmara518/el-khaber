import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminSession } from './admin-api';

const NOW = 1_800_000_000_000;
const BASE_URL = 'https://admin-api.test/api/v1';
const CSRF_KEY = 'khabir.admin.csrf';
const LEGACY_KEY = 'khabir.admin.session';
const admin = { id: 'admin-test', email: 'admin@example.test', role: 'super_admin' };
const authData = {
  accessToken: 'test-access-token',
  csrfToken: 'test-csrf-token',
  expiresIn: 900,
  user: admin,
};
const rotatedData = {
  accessToken: 'test-rotated-access-token',
  csrfToken: 'test-rotated-csrf-token',
  expiresIn: 900,
  user: admin,
};

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function unauthorized(): Response {
  return response({ error: { code: 'AUTH_REQUIRED', message: 'Unauthorized' } }, 401);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function storageKeys(storage: Storage): string[] {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '');
}

let client: typeof import('./admin-api');
let storage: Storage;
const fetchMock = vi.fn<typeof fetch>();
const dispatchEventMock = vi.fn<(event: Event) => boolean>();

beforeEach(async () => {
  vi.resetModules();
  storage = createStorage();
  // A pre-P3-6 record may contain the refresh token. It must be purged
  // as soon as the client module loads.
  storage.setItem(
    LEGACY_KEY,
    JSON.stringify({ accessToken: 'legacy-access', refreshToken: 'legacy-refresh', expiresAt: 1 }),
  );
  dispatchEventMock.mockReset();
  vi.stubGlobal('window', { localStorage: storage, dispatchEvent: dispatchEventMock });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('NEXT_PUBLIC_API_URL', BASE_URL);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  fetchMock.mockReset();
  fetchMock.mockRejectedValue(new Error('Unexpected mocked request'));
  client = await import('./admin-api');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function signIn(expiresIn = 900): Promise<AdminSession> {
  fetchMock.mockResolvedValueOnce(response({ data: { ...authData, expiresIn } }));
  const result = await client.AdminApi.login(admin.email, 'test-only-password');
  if (!('accessToken' in result)) throw new Error('Expected an admin session');
  fetchMock.mockReset();
  fetchMock.mockRejectedValue(new Error('Unexpected mocked request'));
  return result;
}

describe('AdminApi login and storage', () => {
  it('purges the legacy localStorage session on load', () => {
    expect(storage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('maps the cookie-session login envelope and keeps tokens out of localStorage', async () => {
    fetchMock.mockResolvedValueOnce(response({ data: authData, meta: {} }));

    const result = await client.AdminApi.login(admin.email, 'test-only-password');
    const expected: AdminSession = {
      accessToken: authData.accessToken,
      expiresAt: NOW + 900_000,
      admin,
    };

    expect(result).toEqual(expected);
    expect(client.loadAdminSession()).toEqual(expected);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/admin/auth/web/session/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: admin.email, password: 'test-only-password' }),
    });
    // Only the non-secret CSRF nonce is persisted.
    expect(storage.getItem(CSRF_KEY)).toBe(authData.csrfToken);
    expect(storageKeys(storage)).toEqual([CSRF_KEY]);
    expect(storage.getItem(LEGACY_KEY)).toBeNull();
    expect(JSON.stringify(storageKeys(storage))).not.toContain('session');
  });

  it('returns the MFA challenge and completes only after verification', async () => {
    const challenge = {
      mfaRequired: true,
      challengeToken: 'test-mfa-challenge-token',
      expiresIn: 300,
    };
    fetchMock.mockResolvedValueOnce(response({ data: challenge }));
    const pending = await client.AdminApi.login(admin.email, 'test-only-password');
    expect(pending).toEqual(challenge);
    expect(client.loadAdminSession()).toBeNull();

    fetchMock.mockResolvedValueOnce(response({ data: authData }));
    const session = await client.AdminApi.verifyMfa(challenge.challengeToken, '123456');
    expect(session).toEqual({
      accessToken: authData.accessToken,
      expiresAt: NOW + 900_000,
      admin,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${BASE_URL}/admin/auth/web/session/mfa/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ challengeToken: challenge.challengeToken, code: '123456' }),
      },
    );
  });

  it('does not refresh or retry a rejected login', async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(
      response({ error: { code: 'AUTH_INVALID', message: 'Invalid credentials' } }, 401),
    );

    await expect(client.AdminApi.login(admin.email, 'test-only-password')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // A failed re-login must not destroy the existing in-memory session.
    expect(client.loadAdminSession()).not.toBeNull();
  });

  it('returns no session without a browser window', () => {
    vi.stubGlobal('window', undefined);
    expect(client.loadAdminSession()).toBeNull();
  });
});

describe('AdminApi restore and refresh', () => {
  it('restores the session from the HttpOnly cookie using the stored CSRF nonce', async () => {
    storage.setItem(CSRF_KEY, 'stored-csrf');
    fetchMock.mockResolvedValueOnce(response({ data: rotatedData }));

    await expect(client.AdminApi.restoreSession()).resolves.toEqual({
      accessToken: rotatedData.accessToken,
      expiresAt: NOW + 900_000,
      admin,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/admin/auth/web/session/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'x-khabir-admin-csrf': 'stored-csrf',
      },
    });
    expect(storage.getItem(CSRF_KEY)).toBe(rotatedData.csrfToken);
  });

  it('serialises rotation through the Web Locks API when available', async () => {
    const lockRequest = vi.fn(
      async (_name: string, callback: () => Promise<unknown>): Promise<unknown> => callback(),
    );
    vi.stubGlobal('navigator', { locks: { request: lockRequest } });
    storage.setItem(CSRF_KEY, 'stored-csrf');
    fetchMock.mockResolvedValueOnce(response({ data: rotatedData }));

    await expect(client.AdminApi.restoreSession()).resolves.not.toBeNull();
    expect(lockRequest).toHaveBeenCalledTimes(1);
    expect(lockRequest).toHaveBeenCalledWith('khabir:admin-session-refresh', expect.any(Function));
  });

  it('returns null and clears state when the refresh cookie is rejected', async () => {
    storage.setItem(CSRF_KEY, 'stored-csrf');
    fetchMock.mockResolvedValueOnce(unauthorized());

    await expect(client.AdminApi.restoreSession()).resolves.toBeNull();
    expect(client.loadAdminSession()).toBeNull();
    expect(storage.getItem(CSRF_KEY)).toBeNull();
    expect(dispatchEventMock).toHaveBeenCalled();
    expect((dispatchEventMock.mock.calls[0]?.[0] as Event).type).toBe(
      client.ADMIN_SESSION_EXPIRED_EVENT,
    );
  });

  it('shares one pending rotation across concurrent requests', async () => {
    await signIn(1);
    const rotation = deferred<Response>();
    const rotationStarted = deferred<void>();
    fetchMock.mockImplementation(async (input) => {
      if (input === `${BASE_URL}/admin/auth/web/session/refresh`) {
        rotationStarted.resolve();
        return rotation.promise;
      }
      return response({ data: { path: input } });
    });

    const first = client.AdminApi.get('/admin/users');
    const second = client.AdminApi.get('/admin/orders');
    const results = Promise.all([first, second]);
    await rotationStarted.promise;
    expect(
      fetchMock.mock.calls.filter(([url]) => url === `${BASE_URL}/admin/auth/web/session/refresh`),
    ).toHaveLength(1);
    rotation.resolve(response({ data: rotatedData }));

    await expect(results).resolves.toEqual([
      { path: `${BASE_URL}/admin/users` },
      { path: `${BASE_URL}/admin/orders` },
    ]);
    expect(client.loadAdminSession()?.accessToken).toBe(rotatedData.accessToken);
  });

  it('does not attempt a refresh when the session is still fresh', async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(response({ data: [] }));

    await expect(client.AdminApi.get('/admin/users')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/admin/users`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authData.accessToken}`,
      },
      credentials: 'include',
    });
  });
});

describe('AdminApi lists', () => {
  it('preserves the data array and top-level pagination metadata', async () => {
    await signIn();
    const items = [{ id: 'item-test' }];
    const meta = { page: 2, limit: 10, total: 25, totalPages: 3, hasNext: true };
    fetchMock.mockResolvedValueOnce(response({ data: items, meta }));

    await expect(client.AdminApi.list('/admin/users?page=2&limit=10')).resolves.toEqual({
      items,
      meta,
    });
  });

  it('provides metadata when absent', async () => {
    await signIn();
    const items = [{ id: 'item-test' }];
    fetchMock.mockResolvedValueOnce(response({ data: items }));

    await expect(client.AdminApi.list('/admin/users')).resolves.toEqual({
      items,
      meta: { page: 1, limit: items.length, total: items.length, totalPages: 1, hasNext: false },
    });
  });
});

describe('AdminApi refresh and retry', () => {
  it('refreshes on 401 and retries the original method, path and body with the rotated token', async () => {
    await signIn();
    const body = { status: 'APPROVED' };
    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(response({ data: rotatedData }))
      .mockResolvedValueOnce(response({ data: { updated: true } }));

    await expect(client.AdminApi.put('/admin/users/item-test', body)).resolves.toEqual({
      updated: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenNthCalledWith(1, `${BASE_URL}/admin/users/item-test`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authData.accessToken}`,
      },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, `${BASE_URL}/admin/auth/web/session/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'x-khabir-admin-csrf': authData.csrfToken,
      },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(3, `${BASE_URL}/admin/users/item-test`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rotatedData.accessToken}`,
      },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    expect(client.loadAdminSession()).toEqual({
      accessToken: rotatedData.accessToken,
      expiresAt: NOW + 900_000,
      admin,
    });
    expect(storage.getItem(CSRF_KEY)).toBe(rotatedData.csrfToken);
  });

  it('stops after a second 401 and clears the session', async () => {
    await signIn();
    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(response({ data: rotatedData }))
      .mockResolvedValueOnce(unauthorized());

    await expect(client.AdminApi.get('/admin/users')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_REQUIRED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(client.loadAdminSession()).toBeNull();
    expect(storage.getItem(CSRF_KEY)).toBeNull();
  });

  it('clears the session without retrying when the refresh is rejected', async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(unauthorized());

    await expect(client.AdminApi.get('/admin/users')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_REQUIRED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(client.loadAdminSession()).toBeNull();
    expect(dispatchEventMock).toHaveBeenCalledTimes(1);
  });

  it.each([1, 59])('proactively rotates access expiring in %s seconds', async (expiresIn) => {
    await signIn(expiresIn);
    fetchMock
      .mockResolvedValueOnce(response({ data: rotatedData }))
      .mockResolvedValueOnce(response({ data: { ready: true } }));

    await expect(client.AdminApi.get('/admin/users')).resolves.toEqual({ ready: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${BASE_URL}/admin/auth/web/session/refresh`,
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(2, `${BASE_URL}/admin/users`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rotatedData.accessToken}`,
      },
      credentials: 'include',
    });
  });

  it('does not proactively refresh at the exact sixty-second boundary', async () => {
    await signIn(60);
    fetchMock.mockResolvedValueOnce(response({ data: [] }));

    await expect(client.AdminApi.get('/admin/users')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not send the protected request when proactive refresh is rejected', async () => {
    await signIn(1);
    fetchMock.mockResolvedValueOnce(unauthorized());

    await expect(client.AdminApi.get('/admin/users')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_REQUIRED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE_URL}/admin/auth/web/session/refresh`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(client.loadAdminSession()).toBeNull();
  });

  it('returns false from refresh without a stored CSRF nonce or cookie', async () => {
    fetchMock.mockResolvedValueOnce(unauthorized());
    await expect(client.AdminApi.refresh()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('AdminApi logout', () => {
  it('clears local state and revokes the cookie session with CSRF', async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await client.AdminApi.logout();
    expect(client.loadAdminSession()).toBeNull();
    expect(storage.getItem(CSRF_KEY)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/admin/auth/web/session/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'x-khabir-admin-csrf': authData.csrfToken,
      },
    });
    expect(dispatchEventMock).not.toHaveBeenCalled();
  });

  it('clears local state even if revocation fails over the network', async () => {
    await signIn();
    fetchMock.mockRejectedValueOnce(new TypeError('Simulated offline'));

    await expect(client.AdminApi.logout()).resolves.toBeUndefined();
    expect(client.loadAdminSession()).toBeNull();
    expect(storage.getItem(CSRF_KEY)).toBeNull();
  });
});

describe('AdminApi errors', () => {
  it('normalizes network errors without clearing the in-memory session', async () => {
    const stored = await signIn();
    fetchMock.mockRejectedValueOnce(new TypeError('Simulated internal transport detail'));

    const result = client.AdminApi.get('/admin/users');
    await expect(result).rejects.toBeInstanceOf(client.AdminApiError);
    await expect(result).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(client.loadAdminSession()).toEqual(stored);
  });

  it('maps forbidden errors without refreshing or clearing the session', async () => {
    const stored = await signIn();
    fetchMock.mockResolvedValueOnce(
      response({ error: { code: 'FORBIDDEN', message: 'Simulated detail' } }, 403),
    );

    await expect(client.AdminApi.get('/admin/users')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(client.loadAdminSession()).toEqual(stored);
  });
});
