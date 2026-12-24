import axios from 'axios';

export const TOKEN_KEY = 'cinova_token';
const LEGACY_TOKEN_KEY = 'cinecrew_token';

export const getAuthToken = () => {
  const current = localStorage.getItem(TOKEN_KEY);
  if (current) return current;
  const legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
  if (legacy) {
    localStorage.setItem(TOKEN_KEY, legacy);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    return legacy;
  }
  return null;
};

export const setAuthToken = (token) => {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  }
};

export const clearAuthToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
};

export const API_BASE = (import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '');

const api = axios.create({
  baseURL: `${API_BASE}/api`,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const unauthorizedListeners = new Set();

export const onUnauthorized = (handler) => {
  unauthorizedListeners.add(handler);
  return () => unauthorizedListeners.delete(handler);
};

const notifyUnauthorized = () => {
  unauthorizedListeners.forEach((handler) => {
    try {
      handler();
    } catch {
      // ignore listener errors
    }
  });
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url = error.config?.url || '';
      const isAuthRoute =
        url.includes('/auth/login') ||
        url.includes('/auth/register') ||
        url.includes('/auth/forgot-password') ||
        url.includes('/auth/reset-password');
      if (!isAuthRoute) {
        const hadToken = Boolean(getAuthToken());
        clearAuthToken();
        if (hadToken) {
          notifyUnauthorized();
        }
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Fetches a short-lived, single-video signed streaming URL from the backend
 * so the user's long-lived session JWT is never placed in query strings.
 */
export const fetchSignedVideoStreamUrl = async (videoId) => {
  const { data } = await api.get(`/videos/${videoId}/stream-url`);
  if (!data?.streamPath) {
    throw new Error('Unable to prepare video stream.');
  }
  return `${API_BASE}${data.streamPath}`;
};

export default api;
