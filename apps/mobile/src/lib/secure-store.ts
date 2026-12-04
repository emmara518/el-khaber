/**
 * Secure storage for the refresh token. Backed by `expo-secure-store`
 * which uses the platform keychain (iOS Keychain / Android EncryptedSharedPreferences).
 * The refresh token is the only durable credential; the access token is
 * held in memory and rebuilt via `bootstrap()`.
 *
 * Web fallback (web session persistence): `expo-secure-store` has no native
 * module on Expo Web, so the keychain calls throw at runtime. When the native
 * store is unavailable, the session is stored in `window.sessionStorage`
 * (NEVER `localStorage`). This keeps the session across a page reload or a
 * direct link inside the same browser tab, which `sessionStorage` scopes to
 * the tab. Tradeoff: closing the tab (or opening the link in a new tab)
 * clears the session, so the user signs in again; credentials are never
 * written to durable browser storage. Native behavior is unchanged.
 *
 * If neither the native store nor web session storage is usable (SSR, storage
 * disabled, quota/access exceptions), the code falls back to a process-local
 * in-memory map with identical get/set/delete semantics. Every storage
 * operation is guarded so a storage failure degrades to memory instead of
 * crashing the session bootstrap. The same async get/set/delete API is kept
 * for all backends.
 *
 * Source: docs/05_TECH_ARCHITECTURE.md §6, Task #002 §17.
 */

import * as SecureStore from 'expo-secure-store';

const REFRESH_KEY = 'khabir.auth.refreshToken';
const USER_KEY = 'khabir.auth.user';

/** Probe key: confirms the browser store is readable/writable before use. */
const WEB_PROBE_KEY = 'khabir.auth.probe';

export interface StoredSession {
  refreshToken: string;
  user: unknown;
}

/**
 * Minimal structural view of `window.sessionStorage`. Kept local so the
 * fallback compiles on native/test runtimes without DOM typings.
 */
interface WebSessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memoryFallback = new Map<string, string>();

async function isNativeStoreAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Resolve browser session storage without assuming it exists or works.
 * Some browsers expose `sessionStorage` but throw on access (private mode,
 * blocked cookies, disabled storage), so a write/read/remove probe is used
 * and any exception yields `null`.
 */
function getWebSessionStorage(): WebSessionStorage | null {
  try {
    const storage = (globalThis as { window?: { sessionStorage?: WebSessionStorage } }).window
      ?.sessionStorage;
    if (storage === undefined || storage === null) {
      return null;
    }
    storage.setItem(WEB_PROBE_KEY, '1');
    const probe = storage.getItem(WEB_PROBE_KEY);
    storage.removeItem(WEB_PROBE_KEY);
    return probe === '1' ? storage : null;
  } catch {
    return null;
  }
}

/** Read order: native keychain -> web session storage -> in-memory map. */
async function getItem(key: string): Promise<string | null> {
  if (await isNativeStoreAvailable()) {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      // Native module present but failing: continue to the web/memory path.
    }
  }
  const webStorage = getWebSessionStorage();
  if (webStorage !== null) {
    try {
      const value = webStorage.getItem(key);
      if (value !== null) {
        return value;
      }
    } catch {
      // Blocked/quota failures fall through to the in-memory map.
    }
  }
  return memoryFallback.get(key) ?? null;
}

/** Write order: native keychain -> web session storage -> in-memory map. */
async function setItem(key: string, value: string): Promise<void> {
  if (await isNativeStoreAvailable()) {
    try {
      await SecureStore.setItemAsync(key, value);
      return;
    } catch {
      // Native module present but failing: continue to the web/memory path.
    }
  }
  const webStorage = getWebSessionStorage();
  if (webStorage !== null) {
    try {
      webStorage.setItem(key, value);
      return;
    } catch {
      // Blocked/quota failures fall through to the in-memory map.
    }
  }
  memoryFallback.set(key, value);
}

/** Delete from every reachable backend; failures never throw. */
async function deleteItem(key: string): Promise<void> {
  if (await isNativeStoreAvailable()) {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Native module present but failing: continue to the web/memory path.
    }
  }
  const webStorage = getWebSessionStorage();
  if (webStorage !== null) {
    try {
      webStorage.removeItem(key);
    } catch {
      // Still clear the in-memory copy below.
    }
  }
  memoryFallback.delete(key);
}

export async function storeSession(session: StoredSession): Promise<void> {
  await setItem(REFRESH_KEY, session.refreshToken);
  await setItem(USER_KEY, JSON.stringify(session.user));
}

export async function loadStoredSession(): Promise<StoredSession | null> {
  const refreshToken = await getItem(REFRESH_KEY);
  if (refreshToken === null || refreshToken.length === 0) {
    return null;
  }
  const userRaw = await getItem(USER_KEY);
  if (userRaw === null) {
    return { refreshToken, user: null };
  }
  try {
    return { refreshToken, user: JSON.parse(userRaw) as unknown };
  } catch {
    return { refreshToken, user: null };
  }
}

export async function clearStoredSession(): Promise<void> {
  await deleteItem(REFRESH_KEY);
  await deleteItem(USER_KEY);
}
