import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getToken, setToken } from './api';
import { AuthUser } from './types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { name: string; email: string; password: string; phone?: string; role: 'learner' | 'parent' }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const USER_CACHE_KEY = 'firstgear_user';

function readCachedUser(): AuthUser | null {
  try {
    // Always use per-tab sessionStorage so cached user matches the per-tab JWT token.
    localStorage.removeItem(USER_CACHE_KEY);
    const raw = sessionStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(u: AuthUser | null) {
  try {
    localStorage.removeItem(USER_CACHE_KEY);
    if (u) sessionStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    else sessionStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initialToken = getToken();
  const initialUser = initialToken ? readCachedUser() : null;
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [loading, setLoading] = useState(Boolean(initialToken && !initialUser));

  useEffect(() => {
    const token = getToken();
    if (!token) {
      writeCachedUser(null);
      setLoading(false);
      return;
    }
    apiRequest<AuthUser>('/auth/me')
      .then((fresh) => {
        writeCachedUser(fresh);
        setUser(fresh);
      })
      .catch(() => {
        setToken(null);
        writeCachedUser(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(res.accessToken);
    writeCachedUser(res.user);
    setUser(res.user);
  };

  const register = async (payload: { name: string; email: string; password: string; phone?: string; role: 'learner' | 'parent' }) => {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setToken(res.accessToken);
    writeCachedUser(res.user);
    setUser(res.user);
  };

  const logout = () => {
    setToken(null);
    writeCachedUser(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
