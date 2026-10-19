/** Client for the HUB's local API. Failures carry the server's message and error code. */

export class ApiError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('O Hub do Editor não está respondendo. A janela do servidor ainda está aberta?');
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (data?.code === 'LOGIN_REQUIRED') {
    // On a server the session expired (or the password changed): back to the login page.
    window.location.assign('/login');
  }
  if (!response.ok) {
    throw new ApiError(data?.error ?? `Erro HTTP ${response.status}.`, { status: response.status, code: data?.code });
  }
  return data;
}

const path = (template, id) => template.replace(':id', encodeURIComponent(id));

export const api = {
  health: () => request('GET', '/api/health'),
  resolve: (url) => request('POST', '/api/resolve', { url }),

  createJob: (payload) => request('POST', '/api/jobs', payload),
  removeJob: (id) => request('DELETE', path('/api/jobs/:id', id)),
  jobFileUrl: (id) => path('/api/jobs/:id/file', id),
  jobEventsUrl: '/api/jobs/events',

  sunoStreamUrl: (id) => path('/api/suno/:id/stream', id),

  instagramSession: {
    get: () => request('GET', '/api/instagram/session'),
    save: (cookies) => request('PUT', '/api/instagram/session', { cookies }),
    clear: () => request('DELETE', '/api/instagram/session'),
  },
};
