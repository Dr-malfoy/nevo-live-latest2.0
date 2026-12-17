import axios from 'axios';
import { Capacitor } from '@capacitor/core';

const isNative = Capacitor.isNativePlatform();
const isLocalWeb =
  !isNative &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const API_BASE = isLocalWeb
  ? '/api'
  : (import.meta.env.VITE_API_URL || 'https://navolive-app.onrender.com/api');

const client = axios.create({
  baseURL: API_BASE,
});

export function getDeviceId(): string {
  if (typeof window === 'undefined') return '';
  let id = localStorage.getItem('app_device_id');
  if (!id) {
    id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
    localStorage.setItem('app_device_id', id);
  }
  return id;
}

/**
 * Clear only the currently active account session from localStorage while keeping
 * any other saved accounts intact for quick switching.
 */
export function clearActiveAuthStorage(): void {
  if (typeof window === 'undefined') return;
  const raw = localStorage.getItem('auth-storage');
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    const state = parsed?.state;
    if (!state) {
      localStorage.removeItem('auth-storage');
      return;
    }
    const activeToken = state.token;
    const activeUserId = state.user?._id;
    const remaining = Array.isArray(state.savedAccounts)
      ? state.savedAccounts.filter(
          (a: any) =>
            a?.token !== activeToken &&
            (!activeUserId || a?.user?._id !== activeUserId)
        )
      : [];

    if (remaining.length === 0) {
      localStorage.removeItem('auth-storage');
      return;
    }

    parsed.state = {
      ...state,
      user: null,
      token: null,
      isAuthenticated: false,
      savedAccounts: remaining,
    };
    localStorage.setItem('auth-storage', JSON.stringify(parsed));
  } catch {
    localStorage.removeItem('auth-storage');
  }
}

client.interceptors.request.use((config) => {
  const deviceId = getDeviceId();
  if (deviceId) {
    config.headers['X-Device-Id'] = deviceId;
  }

  // Respect an explicit Authorization header (e.g. during account-switch token verification)
  if (!config.headers.Authorization) {
    const stored = localStorage.getItem('auth-storage');
    if (stored) {
      try {
        const { state } = JSON.parse(stored);
        const token = state?.token;
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
      } catch {}
    }
  }
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.config?.headers?.['X-Skip-Auth-Redirect'] === '1') {
      return Promise.reject(err);
    }

    const status = err.response?.status;
    const msg = String(err.response?.data?.error || '').toLowerCase();
    const isBlockedAccount =
      status === 403 && (msg.includes('banned') || msg.includes('deleted'));
    if (status === 401 || isBlockedAccount) {
      clearActiveAuthStorage();
      if (
        typeof window !== 'undefined' &&
        window.location.pathname !== '/login' &&
        window.location.pathname !== '/register'
      ) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export default client;
