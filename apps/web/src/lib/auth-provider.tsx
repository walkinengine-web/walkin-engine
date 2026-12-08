'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { resolveApiUrl } from '@/lib/api';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  tenantId?: string;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  register: (email: string, password: string, firstName: string, lastName: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Runtime host mapping (same source as every other API client in the app):
// opening the app on 127.0.0.1:3000 targets 127.0.0.1:3001, on a LAN IP the
// same-machine API — so auth never points at a host the browser isn't on
// (the old build-time-baked "http://localhost:3001" broke login whenever the
// app was opened via anything but the exact localhost origin).
const API_URL = resolveApiUrl();

/** Remove session keys from BOTH stores — a login in one store must not
 *  leave a stale token in the other. */
function clearSessionStores() {
  for (const store of [localStorage, sessionStorage]) {
    store.removeItem('accessToken');
    store.removeItem('refreshToken');
    store.removeItem('user');
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  // Session can live in localStorage (remember-me) or sessionStorage (this
  // window only). Check both so either login choice is honoured on reload.
  useEffect(() => {
    const token = localStorage.getItem('accessToken') ?? sessionStorage.getItem('accessToken');
    const storedUser = localStorage.getItem('user') ?? sessionStorage.getItem('user');

    if (token && storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        clearSessionStores();
      }
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    // The marketing home page is public — anonymous visitors browse it, and
    // logged-in users are sent to their dashboard by the page itself.
    const publicPaths = ['/', '/login', '/register', '/forgot-password', '/reset-password', '/auth/verify-email', '/admin/login'];
    if (!user && !isLoading && !publicPaths.includes(pathname)) {
      router.push('/login');
    }
  }, [user, isLoading, pathname, router]);

  // remember=false (explicit) → keep the session in sessionStorage so a new
  // browser tab/window signs the user back in but closing the browser signs
  // them out. remember=true/undefined → durable localStorage session (the
  // historical behaviour). Both store the same token keys in ONE store, and
  // the boot effect below checks both, so either choice logs out cleanly.
  async function login(email: string, password: string, remember = true) {
    const res = await fetchWithTimeout(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) throw new Error((await res.json()).message || 'Login failed');

    const data = await res.json();
    clearSessionStores();
    const store = remember ? localStorage : sessionStorage;
    store.setItem('accessToken', data.accessToken);
    store.setItem('refreshToken', data.refreshToken);
    store.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
  }

  async function register(email: string, password: string, firstName: string, lastName: string) {
    const res = await fetchWithTimeout(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, firstName, lastName }),
    });

    if (!res.ok) throw new Error((await res.json()).message || 'Registration failed');

    const data = await res.json();
    const token = data.token || data.accessToken;
    if (!token) throw new Error('Server did not return a session token');
    clearSessionStores();
    localStorage.setItem('accessToken', token);
    if (data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
    if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user || { id: '', email, firstName, lastName, role: 'TENANT_ADMIN' });
  }

  // Without a timeout a slow/dead API leaves buttons stuck on "Creating account…"
  // forever with no error. Abort after 30s and surface a clear message.
  async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('The server took too long to respond. Please try again.');
      }
      if (err instanceof TypeError) {
        throw new Error(`Could not reach the server at ${API_URL}. Is the API running?`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function logout() {
    const token = localStorage.getItem('accessToken');
    if (token) {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    setUser(null);
    router.push('/login');
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
