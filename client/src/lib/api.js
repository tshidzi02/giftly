import { auth } from './firebase.js';

// In production, Hosting rewrites /api/** to the `api` Cloud Function on the
// same origin, so BASE is empty. Locally, set VITE_API_URL to the emulator URL.
const BASE = import.meta.env.VITE_API_URL || '';

// Authenticated request as the receiver (attaches Firebase ID token).
async function authed(path, options = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(BASE + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

// Public request (gifter flows — no Firebase token).
async function open(path, options = {}) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

export const api = {
  // receiver
  bootstrap: () => authed('/api/receiver/bootstrap', { method: 'POST' }),
  getMe: () => authed('/api/receiver/me'),
  updateMe: (data) => authed('/api/receiver/me', { method: 'PUT', body: JSON.stringify(data) }),
  generateWelcome: () => authed('/api/welcome/generate', { method: 'POST' }),
  previewAsGifter: () => authed('/api/receiver/preview'),
  // gifters (managed by receiver)
  listGifters: () => authed('/api/gifters'),
  addGifter: (name) => authed('/api/gifters', { method: 'POST', body: JSON.stringify({ name }) }),
  removeGifter: (id) => authed(`/api/gifters/${id}`, { method: 'DELETE' }),
  // gifts (receiver)
  listGifts: () => authed('/api/gifts'),
  addGift: (g) => authed('/api/gifts', { method: 'POST', body: JSON.stringify(g) }),
  updateGift: (id, g) => authed(`/api/gifts/${id}`, { method: 'PUT', body: JSON.stringify(g) }),
  reorderGifts: (ids) => authed('/api/gifts/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),
  previewGift: (link) =>
    authed('/api/gifts/preview', { method: 'POST', body: JSON.stringify({ link }) }),
  importWishlist: (link) =>
    authed('/api/gifts/import', { method: 'POST', body: JSON.stringify({ link }) }),
  importFile: (kind, content) =>
    authed('/api/gifts/import-file', { method: 'POST', body: JSON.stringify({ kind, content }) }),
  bulkAddGifts: (gifts) =>
    authed('/api/gifts/bulk', { method: 'POST', body: JSON.stringify({ gifts }) }),
  removeGift: (id) => authed(`/api/gifts/${id}`, { method: 'DELETE' }),
  // gifter (public)
  gifterLogin: (email, code) =>
    open('/api/gifter/login', { method: 'POST', body: JSON.stringify({ email, code }) }),
  gifterAvatar: (gifterId, avatar) =>
    open('/api/gifter/avatar', { method: 'POST', body: JSON.stringify({ gifterId, avatar }) }),
  gifterWelcome: (gifterId) => open(`/api/gifter/${gifterId}/welcome`),
  gifterGifts: (gifterId) => open(`/api/gifter/${gifterId}/gifts`),
  gifterClaim: (gifterId, giftId) =>
    open(`/api/gifter/${gifterId}/claim`, { method: 'POST', body: JSON.stringify({ giftId }) }),
};