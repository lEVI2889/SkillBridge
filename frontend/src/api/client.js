const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

const TOKEN_KEY = 'skillbridge_dev_token';
const USER_KEY = 'skillbridge_dev_user';

export function getStoredAuth() {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  const rawUser = localStorage.getItem(USER_KEY);
  let user = null;
  try {
    user = rawUser ? JSON.parse(rawUser) : null;
  } catch {
    user = null;
  }
  return { token, user };
}

export function setStoredAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const activeToken = token !== undefined ? token : getStoredAuth().token;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.errors = data.errors || {};
    throw err;
  }
  return data;
}

export const api = {
  getDevPersonas: () => request('/api/auth/dev-personas'),
  devLogin: (personaId) => request('/api/auth/dev-login', { method: 'POST', body: { personaId } }),
  getSkills: (q = '') => request(`/api/skills${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  getPublicJobs: (status = 'open') =>
    request(`/api/jobs${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  getMyJobs: () => request('/api/jobs/mine'),
  createJob: (payload) => request('/api/jobs', { method: 'POST', body: payload }),
  updateJob: (id, payload) => request(`/api/jobs/${id}`, { method: 'PATCH', body: payload }),
  closeJob: (id) => request(`/api/jobs/${id}/close`, { method: 'PATCH' }),
  reopenJob: (id, payload) => request(`/api/jobs/${id}/reopen`, { method: 'PATCH', body: payload }),
  deleteJob: (id) => request(`/api/jobs/${id}`, { method: 'DELETE' }),
};
