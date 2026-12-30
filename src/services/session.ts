/**
 * Bearer-token session storage.
 *
 * The backend issues Laravel Sanctum personal access tokens (no SPA cookie flow).
 * The token is kept in sessionStorage rather than localStorage: it is scoped to the
 * browser tab, is cleared when the tab closes, and is revoked on logout.
 * Passwords are never stored.
 */

const TOKEN_KEY = 'medcalibrate.auth.token';
const USER_KEY = 'medcalibrate.auth.user';

export const AUTH_UNAUTHORIZED_EVENT = 'medcalibrate:unauthorized';

function safeGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private mode; the in-memory session still works.
  }
}

function safeRemove(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access failures.
  }
}

export function getStoredToken(): string | null {
  return safeGet(TOKEN_KEY);
}

export function setStoredSession(token: string, user: unknown): void {
  safeSet(TOKEN_KEY, token);
  safeSet(USER_KEY, JSON.stringify(user));
}

export function getStoredUser<T>(): T | null {
  const raw = safeGet(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  safeRemove(TOKEN_KEY);
  safeRemove(USER_KEY);
}

export function notifyUnauthorized(): void {
  window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));
}
