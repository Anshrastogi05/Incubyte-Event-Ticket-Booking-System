import { createContext, useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  loginRequest,
  registerRequest,
  type AuthUser,
  type LoginPayload,
  type RegisterPayload,
} from '../services/authService';

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

function getSafeStorage(): Storage | null {
  if (typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function') {
    return window.localStorage;
  }
  return null;
}

function readStoredUser(): AuthUser | null {
  const raw = getSafeStorage()?.getItem('auth_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());
  const [token, setToken] = useState<string | null>(
    () => getSafeStorage()?.getItem('auth_token') ?? null,
  );

  const persistSession = useCallback((nextUser: AuthUser, nextToken: string) => {
    const storage = getSafeStorage();
    storage?.setItem('auth_user', JSON.stringify(nextUser));
    storage?.setItem('auth_token', nextToken);
    setUser(nextUser);
    setToken(nextToken);
  }, []);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const response = await loginRequest(payload);
      persistSession(response.user, response.token);
    },
    [persistSession],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const response = await registerRequest(payload);
      persistSession(response.user, response.token);
    },
    [persistSession],
  );

  const logout = useCallback(() => {
    const storage = getSafeStorage();
    storage?.removeItem('auth_user');
    storage?.removeItem('auth_token');
    setUser(null);
    setToken(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      login,
      register,
      logout,
    }),
    [user, token, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
