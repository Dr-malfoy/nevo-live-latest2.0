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

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : '';
}

function writeCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=315360000; SameSite=Lax`;
  } catch {}
}

export function getDeviceId(): string {
  if (typeof window === 'undefined') return '';
  let id = localStorage.getItem('app_device_id') || readCookie('app_device_id');
  if (!id) {
    id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
  }
  localStorage.setItem('app_device_id', id);
  writeCookie('app_device_id', id);
  return id;
}

export function getDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = String(navigator.userAgent || '').trim();
  if (!ua) return 'Unknown Device';

  const androidMatch = ua.match(/Android\s+([\d.]+)(?:;\s*([^;)]+))?/i);
  if (androidMatch) {
    const version = androidMatch[1] || '';
    const model = (androidMatch[2] || '').replace(/\s*Build\/.*/i, '').trim();
    return model ? `Android ${version} (${model})`.trim() : `Android ${version}`.trim();
  }

  if (/iPhone/i.test(ua)) {
    const iosMatch = ua.match(/OS\s+([\d_]+)/i);
    const ver = iosMatch ? iosMatch[1].replace(/_/g, '.') : '';
    return ver ? `iPhone (iOS ${ver})` : 'iPhone';
  }
  if (/iPad/i.test(ua)) {
    return 'iPad';
  }

  let os = 'Desktop';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return browser ? `${os} · ${browser}` : os;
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
  const deviceName = getDeviceName();
  if (deviceName) {
    config.headers['X-Device-Name'] = deviceName;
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
