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
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json' };
  const activeToken = token !== undefined ? token : getStoredAuth().token;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? (isFormData ? body : JSON.stringify(body)) : undefined,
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

async function fetchBlob(path, { token } = {}) {
  const headers = {};
  const activeToken = token !== undefined ? token : getStoredAuth().token;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.blob();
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

  // CV Upload & Management (/api/cv)
  listCVs: () => request('/api/cv'),
  getCV: (id) => request(`/api/cv/${id}`),
  uploadCV: (formData) => request('/api/cv/upload', { method: 'POST', body: formData }),
  renameCV: (id, fileName) =>
    request(`/api/cv/${id}/rename`, { method: 'PUT', body: { fileName } }),
  replaceCV: (id, formData) => request(`/api/cv/${id}/replace`, { method: 'PUT', body: formData }),
  deleteCV: (id) => request(`/api/cv/${id}`, { method: 'DELETE' }),
  setActiveCV: (id) => request(`/api/cv/${id}/set-active`, { method: 'PUT' }),
  setTargetRole: (id, targetRole) =>
    request(`/api/cv/${id}/target-role`, { method: 'PUT', body: { targetRole } }),
  addCVSkill: (id, payload) =>
    request(`/api/cv/${id}/skills`, { method: 'POST', body: payload }),
  editCVSkill: (id, skillId, payload) =>
    request(`/api/cv/${id}/skills/${skillId}`, { method: 'PUT', body: payload }),
  deleteCVSkill: (id, skillId) =>
    request(`/api/cv/${id}/skills/${skillId}`, { method: 'DELETE' }),
  getCVFileBlob: (id, download = false) =>
    fetchBlob(`/api/cv/${id}/file${download ? '?download=1' : ''}`),
};
