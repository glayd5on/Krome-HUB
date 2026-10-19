import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { JobQueue } from '../src/jobs/JobQueue.js';

const PASSWORD = 'senha-de-teste';
const HOST = 'hub.example.app';

let server;
let port;
let workRoot;

before(async () => {
  workRoot = await mkdtemp(path.join(os.tmpdir(), 'krome-auth-'));
  const jobs = await JobQueue.create({ workRoot, concurrency: 1 });
  const app = createApp({
    providers: { get: () => null, match: () => null },
    jobs,
    tools: { ffmpeg: 'test', ytDlp: 'test' },
    instagramCookies: { status: async () => ({ configured: false }) },
    password: PASSWORD,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  port = server.address().port;
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await rm(workRoot, { recursive: true, force: true });
});

/** Requests addressed to a public host name, as they arrive behind Railway's proxy. */
function request(method, urlPath, { headers = {}, form } = {}) {
  return new Promise((resolve, reject) => {
    const payload = form === undefined ? undefined : new URLSearchParams(form).toString();
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: urlPath,
      headers: {
        Host: HOST,
        'X-Forwarded-Proto': 'https',
        ...(payload && { 'Content-Type': 'application/x-www-form-urlencoded' }),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        const isJson = res.headers['content-type']?.includes('json');
        resolve({ status: res.statusCode, headers: res.headers, body: isJson ? JSON.parse(raw) : raw });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function signIn() {
  const response = await request('POST', '/login', { headers: { Origin: `https://${HOST}` }, form: { password: PASSWORD } });
  return response.headers['set-cookie'][0].split(';')[0];
}

describe('password login (server mode)', () => {
  it('answers the health check without a session, from any host', async () => {
    const { status, body } = await request('GET', '/healthz', { headers: { Host: 'healthcheck.railway.app' } });
    assert.equal(status, 200);
    assert.deepEqual(body, { ok: true });
  });

  it('sends pages to the login and refuses the API', async () => {
    const page = await request('GET', '/');
    assert.equal(page.status, 303);
    assert.equal(page.headers.location, '/login');

    const api = await request('GET', '/api/health');
    assert.equal(api.status, 401);
    assert.equal(api.body.code, 'LOGIN_REQUIRED');

    const login = await request('GET', '/login');
    assert.equal(login.status, 200);
    assert.match(login.body, /type="password"/);
  });

  it('rejects a wrong password', async () => {
    const { status, body, headers } = await request('POST', '/login', { form: { password: 'errada' } });
    assert.equal(status, 401);
    assert.match(body, /Senha incorreta/);
    assert.equal(headers['set-cookie'], undefined);
  });

  it('signs in with a HttpOnly, Secure, SameSite=Strict cookie', async () => {
    const response = await request('POST', '/login', { form: { password: PASSWORD } });
    assert.equal(response.status, 303);
    assert.equal(response.headers.location, '/');

    const cookie = response.headers['set-cookie'][0];
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /SameSite=Strict/);

    const health = await request('GET', '/api/health', { headers: { Cookie: cookie.split(';')[0] } });
    assert.equal(health.status, 200);
    assert.equal(health.body.login, true);
  });

  it('refuses forged and tampered sessions', async () => {
    const cookie = await signIn();
    const [name, value] = cookie.split('=');
    const [expires, signature] = value.split('.');
    const forged = `${name}=${Number(expires) + 1}.${signature}`;
    assert.equal((await request('GET', '/api/health', { headers: { Cookie: forged } })).status, 401);
    assert.equal((await request('GET', '/api/health', { headers: { Cookie: `${name}=x` } })).status, 401);
  });

  it('still refuses cross-site requests, even signed in', async () => {
    const cookie = await signIn();
    const crossSite = await request('GET', '/api/health', { headers: { Cookie: cookie, Origin: 'https://evil.example' } });
    assert.equal(crossSite.status, 403);

    const login = await request('POST', '/login', { headers: { Origin: 'https://evil.example' }, form: { password: PASSWORD } });
    assert.equal(login.status, 403);

    const sameSite = await request('GET', '/api/health', { headers: { Cookie: cookie, Origin: `https://${HOST}` } });
    assert.equal(sameSite.status, 200);
  });

  it('reloads links from other sites so the SameSite cookie can come along', async () => {
    const { status, body } = await request('GET', '/', { headers: { 'Sec-Fetch-Site': 'cross-site' } });
    assert.equal(status, 200);
    assert.match(body, /http-equiv="refresh"/);
  });

  it('signs out', async () => {
    const cookie = await signIn();
    const response = await request('POST', '/logout', { headers: { Cookie: cookie, Origin: `https://${HOST}` } });
    assert.equal(response.status, 303);
    assert.match(response.headers['set-cookie'][0], /hub_sessao=;/);
  });

  it('locks out after too many wrong passwords', async () => {
    const from = { 'X-Forwarded-For': '203.0.113.9' };
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request('POST', '/login', { headers: from, form: { password: 'errada' } });
    }
    const blocked = await request('POST', '/login', { headers: from, form: { password: PASSWORD } });
    assert.equal(blocked.status, 429);
  });
});
