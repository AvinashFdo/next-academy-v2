import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import { getToken, clearAuth } from './auth';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000, // 30 seconds - prevents infinite loading states
});

// Attach token to every request
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Public auth endpoints intentionally return 401 for bad credentials — that's
// a form validation error, not an expired session, so it must never trigger
// the global clear-and-redirect below (that was silently discarding failed
// sign-in attempts: the interceptor rejected AND hard-navigated to /login
// before the form's own catch block could ever show the error).
const UNAUTHENTICATED_AUTH_PATHS = ['/api/auth/login', '/api/auth/register', '/api/auth/google'];

// Handle 401s, timeouts, and network failures globally
api.interceptors.response.use(
  (response) => {
    // Any successful write may change what needs attention; the admin bell listens for this.
    const method = (response.config.method ?? 'get').toLowerCase();
    if (method !== 'get' && typeof window !== 'undefined') window.dispatchEvent(new Event('attention:changed'));
    return response;
  },
  (error) => {
    if (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK') {
      // Timeout or network failure - don't redirect to login
      return Promise.reject(
        new Error('Request timed out. Please check your connection and try again.')
      );
    }
    const requestUrl: string = error.config?.url ?? '';
    const isUnauthenticatedAuthRequest = UNAUTHENTICATED_AUTH_PATHS.some((path) =>
      requestUrl.includes(path)
    );
    if (error.response?.status === 401 && !isUnauthenticatedAuthRequest) {
      clearAuth();
      if (typeof window !== 'undefined') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const apiGet = <T>(url: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> =>
  api.get<T>(url, config);

export const apiPost = <T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> =>
  api.post<T>(url, data, config);

export const apiPut = <T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> =>
  api.put<T>(url, data, config);

export const apiPatch = <T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> =>
  api.patch<T>(url, data, config);

export const apiDelete = <T>(url: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> =>
  api.delete<T>(url, config);

export default api;

/** The server's error message for a failed request, or `fallback`. */
export const getApiErrorMessage = (err: unknown, fallback: string): string => {
  const message = (err as { response?: { data?: { error?: unknown } } })?.response?.data?.error;
  return typeof message === 'string' && message ? message : fallback;
};
