import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../services';
import {
  AUTH_UNAUTHORIZED_EVENT,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  setStoredSession,
} from '../services/session';
import type { LoginPayload, User } from '../types/api';
import { useToast } from './toast';

interface AuthContextValue {
  user: User | null;
  initializing: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const toast = useToast();

  // Restore the session for this tab and re-validate the token with /auth/me.
  useEffect(() => {
    let alive = true;
    const token = getStoredToken();
    if (!token) {
      setInitializing(false);
      return () => {
        alive = false;
      };
    }
    const cached = getStoredUser<User>();
    if (cached) setUser(cached);

    api.auth
      .me()
      .then((fresh) => {
        if (!alive) return;
        setUser(fresh);
        setStoredSession(token, fresh);
      })
      .catch(() => {
        if (!alive) return;
        // An invalid or revoked token must never leave a stale cached user signed in.
        clearStoredSession();
        setUser(null);
      })
      .finally(() => {
        if (alive) setInitializing(false);
      });

    return () => {
      alive = false;
    };
  }, []);

  // Any 401 from the API client (expired/revoked token) clears the session.
  useEffect(() => {
    const onUnauthorized = () => {
      toast.clear();
      clearStoredSession();
      setUser(null);
      toast.error('Your session has expired or was revoked. Please sign in again.');
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
  }, [toast]);

  const login = useCallback(async (payload: LoginPayload) => {
    const result = await api.auth.login(payload);
    setStoredSession(result.token, result.user);
    toast.clear();
    setUser(result.user);
    return result.user;
  }, [toast]);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Even if the server cannot be reached, discard the local session.
      // The token expires server-side on its own; the client never keeps it.
    } finally {
      toast.clear();
      clearStoredSession();
      setUser(null);
    }
  }, [toast]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, initializing, login, logout }),
    [user, initializing, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
