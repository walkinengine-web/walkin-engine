import axios, { AxiosInstance, AxiosError } from 'axios';

// Derive the API origin from the app's own origin so that the same build works
// from any host (IP or domain, http or https). NEXT_PUBLIC_API_URL still wins
// when explicitly set at build time; otherwise we reuse the host the browser
// is on, mapping to the known API host/port pair.
function resolveApiUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/?$/, '');
  }
  if (typeof window === 'undefined') return 'http://localhost:3001';
  const { hostname, protocol } = window.location;
  const https = protocol === 'https:';
  if (hostname === 'api.walkinengine.com') return `${https ? 'https' : 'http'}://${hostname}`;
  if (hostname === 'walkinengine.com' || hostname === 'www.walkinengine.com') {
    return `${https ? 'https' : 'http'}://api.walkinengine.com`;
  }
  if (hostname === 'api.staging.walkinengine.com') return `${https ? 'https' : 'http'}://${hostname}`;
  if (hostname === 'staging.walkinengine.com') {
    return `${https ? 'https' : 'http'}://api.staging.walkinengine.com`;
  }
  // IP mode: app served on :3000, api on :3001 (same host).
  return `${protocol}//${hostname}:3001`;
}

export { resolveApiUrl };

const API_URL = resolveApiUrl();

class ApiClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({ baseURL: API_URL });

    this.client.interceptors.request.use((config) => {
      const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    this.client.interceptors.response.use(
      (response) => response.data,
      async (error: AxiosError) => {
        if (error.response?.status === 401 && typeof window !== 'undefined') {
          const refreshing = await this.tryRefresh();
          if (refreshing?.accessToken && error.config) {
            error.config.headers.Authorization = `Bearer ${refreshing.accessToken}`;
            localStorage.setItem('accessToken', refreshing.accessToken);
            return this.client.request(error.config);
          }
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('user');
          if (window.location.pathname !== '/login') {
            window.location.href = '/login';
          }
        }
        return Promise.reject(error);
      },
    );
  }

  private refreshPromise: Promise<{ accessToken: string } | null> | null = null;

  private async tryRefresh(): Promise<{ accessToken: string } | null> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) return null;
      try {
        const res = await fetch(
          `${API_URL}/auth/refresh`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          },
        );
        if (!res.ok) return null;
        const data = await res.json();
        if (data.accessToken) {
          localStorage.setItem('accessToken', data.accessToken);
          return data;
        }
        return null;
      } catch {
        return null;
      } finally {
        // Clear so the NEXT 401 starts a fresh refresh attempt.
        setTimeout(() => {
          this.refreshPromise = null;
        }, 0);
      }
    })();
    return this.refreshPromise;
  }

  get<T = any>(url: string, config?: any): Promise<T> {
    return this.client.get(url, config) as Promise<T>;
  }

  post<T = any>(url: string, data?: any, config?: any): Promise<T> {
    return this.client.post(url, data, config) as Promise<T>;
  }

  put<T = any>(url: string, data?: any, config?: any): Promise<T> {
    return this.client.put(url, data, config) as Promise<T>;
  }

  patch<T = any>(url: string, data?: any, config?: any): Promise<T> {
    return this.client.patch(url, data, config) as Promise<T>;
  }

  delete<T = any>(url: string, config?: any): Promise<T> {
    return this.client.delete(url, config) as Promise<T>;
  }
}

export const apiClient = new ApiClient();
