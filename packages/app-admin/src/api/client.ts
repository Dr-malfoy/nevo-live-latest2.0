import axios from "axios";

const isLocal =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const API_BASE = isLocal
  ? '/api'
  : import.meta.env.VITE_API_URL || 'https://nevo-live-latest-v98z.onrender.com/api';

const client = axios.create({
  baseURL: API_BASE,
  headers: { "Content-Type": "application/json" },
});

client.interceptors.request.use((config) => {
  const stored = localStorage.getItem("admin-auth");
  if (stored) {
    try {
      const { state } = JSON.parse(stored);
      if (state?.token) config.headers.Authorization = `Bearer ${state.token}`;
    } catch {}
  }
  return config;
});

client.interceptors.response.use(
  (r) => r,
  (err) => {
    const status = err.response?.status;
    const msg = String(err.response?.data?.error || '').toLowerCase();
    if (status === 401 || (status === 403 && msg.includes('disabled'))) {
      localStorage.removeItem("admin-auth");
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }
    return Promise.reject(err);
  },
);

export default client;
