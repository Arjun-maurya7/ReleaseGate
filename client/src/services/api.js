import axios from 'axios';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '/api').trim().replace(/\/+$/, '');
export const API_BASE_URL = rawApiBase.endsWith('/api') ? rawApiBase : `${rawApiBase}/api`;

const TOKEN_KEY = 'releasegate_token';

export const getStoredToken = () => localStorage.getItem(TOKEN_KEY);
export const setStoredToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearStoredToken = () => localStorage.removeItem(TOKEN_KEY);

/**
 * Extracts a clean, user-facing error message from an Axios/API error,
 * mapping common HTTP status codes (401, 403, 404, 409, 429) consistently.
 */
export const getErrorMessage = (error, fallback = 'An unexpected error occurred.') => {
  const status = error?.response?.status;
  const apiError = error?.response?.data?.error;
  const rawMessage = apiError?.message || error?.message || '';

  let baseMessage = rawMessage;
  if (!baseMessage) {
    if (status === 401) baseMessage = 'Session expired. Please sign in again.';
    else if (status === 403) baseMessage = 'You do not have permission for this action.';
    else if (status === 404) baseMessage = 'The requested resource was not found.';
    else if (status === 409) baseMessage = 'Conflict detected. Please reload and retry.';
    else if (status === 429) baseMessage = 'Too many requests. Please wait before trying again.';
    else baseMessage = fallback;
  }

  if (Array.isArray(apiError?.details) && apiError.details.length > 0) {
    const first = apiError.details[0];
    if (first?.message) {
      return `${baseMessage} (${first.field ? `${first.field}: ` : ''}${first.message})`;
    }
  }
  return baseMessage;
};

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const url = error?.config?.url || '';
      if (!url.includes('/auth/login') && !url.includes('/auth/register')) {
        // RG-F02: Only clear session if the failed request used the CURRENT token.
        // Prevents a late 401 from an expired token from logging out a newer session.
        const authHeader = error?.config?.headers?.Authorization || '';
        const failedToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const currentToken = getStoredToken() || '';
        if (failedToken && currentToken && failedToken === currentToken) {
          clearStoredToken();
          window.dispatchEvent(new CustomEvent('releasegate:unauthorized'));
        }
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
};

export const projectsApi = {
  list: (params) => api.get('/projects', { params }).then((r) => r.data),
  get: (id) => api.get(`/projects/${id}`).then((r) => r.data),
  create: (payload) => api.post('/projects', payload).then((r) => r.data),
  update: (id, payload) => api.put(`/projects/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/projects/${id}`).then((r) => r.data),
};

export const servicesApi = {
  listByProject: (projectId) =>
    api.get(`/projects/${projectId}/services`).then((r) => r.data),
  create: (projectId, payload) =>
    api.post(`/projects/${projectId}/services`, payload).then((r) => r.data),
  get: (id) => api.get(`/services/${id}`).then((r) => r.data),
  update: (id, payload) => api.put(`/services/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/services/${id}`).then((r) => r.data),
};

export const deploymentsApi = {
  list: (params) => api.get('/deployments', { params }).then((r) => r.data),
  get: (id) => api.get(`/deployments/${id}`).then((r) => r.data),
  create: (payload) => api.post('/deployments', payload).then((r) => r.data),
  update: (id, payload) => api.put(`/deployments/${id}`, payload).then((r) => r.data),
};

export const metricsApi = {
  list: (deploymentId, params) =>
    api.get(`/metrics/${deploymentId}`, { params }).then((r) => r.data),
  aggregate: (deploymentId, params) =>
    api.get(`/metrics/${deploymentId}/aggregate`, { params }).then((r) => r.data),
  ingest: (payload) => api.post('/metrics/ingest', payload).then((r) => r.data),
  upload: (deploymentId, file) => {
    const formData = new FormData();
    formData.append('deploymentId', deploymentId);
    formData.append('file', file);
    return api
      .post('/metrics/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
};

export const policiesApi = {
  list: (params) => api.get('/policies', { params }).then((r) => r.data),
  get: (id) => api.get(`/policies/${id}`).then((r) => r.data),
  create: (payload) => api.post('/policies', payload).then((r) => r.data),
  update: (id, payload) => api.put(`/policies/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/policies/${id}`).then((r) => r.data),
};

export const evaluationsApi = {
  list: (params) => api.get('/evaluations', { params }).then((r) => r.data),
  get: (id) => api.get(`/evaluations/${id}`).then((r) => r.data),
  run: (deploymentId, payload = {}) =>
    api.post(`/evaluations/${deploymentId}/run`, payload).then((r) => r.data),
};

export const approvalsApi = {
  list: (params) => api.get('/approvals', { params }).then((r) => r.data),
  create: (payload) => api.post('/approvals', payload).then((r) => r.data),
};

export const dashboardApi = {
  summary: () => api.get('/dashboard/summary').then((r) => r.data),
};

export const healthApi = {
  check: () => api.get('/health').then((r) => r.data),
};

export default api;
