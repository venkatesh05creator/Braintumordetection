// Shared helper for resolving backend API base URL and image URLs.
//
// In development (localhost), API_BASE_URL defaults to relative '/api' which Vite proxies to localhost:8000.
// In production (Vercel), it defaults to the live Render backend if VITE_API_BASE_URL is not explicitly set.

const isDev = import.meta.env.DEV;

export const BACKEND_ORIGIN = (
  import.meta.env.VITE_API_BASE_URL ||
  (isDev ? '' : 'https://braintumordetection-ttb6.onrender.com')
).replace(/\/+$/, '');

export const API_BASE_URL = BACKEND_ORIGIN ? `${BACKEND_ORIGIN}/api` : '/api';

export const getImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http') || url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (url.startsWith('/uploads')) return BACKEND_ORIGIN ? `${BACKEND_ORIGIN}${url}` : url;
  // Other relative paths (e.g. message attachments) resolve against backend origin or relative path
  const normalized = url.startsWith('/') ? url : `/${url}`;
  return BACKEND_ORIGIN ? `${BACKEND_ORIGIN}${normalized}` : normalized;
};
