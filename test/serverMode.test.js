import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { JobQueue } from '../src/jobs/JobQueue.js';

const HOST = 'hub.example.app';

/** One fake platform that owns `fake:` links and finishes at once. */
const provider = {
  id: 'suno',
  label: 'Fake',
  formats: ['audio'],
  supportsSections: false,
  async download(url, options, task) {
    const filePath = task.file('out.txt');
    await writeFile(filePath, 'conteúdo');
    return { filePath, fileName: 'faixa.txt' };
  },
};

let server;
let port;
let workRoot;

before(async () => {
  workRoot = await mkdtemp(path.join(os.tmpdir(), 'krome-server-'));
  const jobs = await JobQueue.create({ workRoot, concurrency: 1 });
  const app = createApp({
    providers: { get: () => provider, match: (url) => ({ provider, url }) },
    jobs,
    tools: { ffmpeg: 'test', ytDlp: 'test' },
    instagramCookies: { status: async () => ({ configured: false }) },
    host: '0.0.0.0',
    password: null,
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

function request(method, urlPath, headers = {}, body = undefined) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    http.request({
      host: '127.0.0.1',
      port,
      method,
      path: urlPath,
      headers: { Host: HOST, ...(payload && { 'Content-Type': 'application/json' }), ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: res.headers['content-type']?.includes('json') ? JSON.parse(raw) : raw,
        });
      });
    }).on('error', reject).end(payload);
  });
}

/** A browser: the anonymous id cookie the HUB hands out on the first visit. */
async function newBrowser() {
  const { headers } = await request('GET', '/');
  return { Cookie: headers['set-cookie'][0].split(';')[0] };
}

describe('server without a password', () => {
  it('opens the page straight away on the public host', async () => {
    const page = await request('GET', '/');
    assert.equal(page.status, 200);
    assert.match(page.body, /<title>Hub do Editor<\/title>/);

    const health = await request('GET', '/api/health', { Origin: `https://${HOST}` });
    assert.equal(health.status, 200);
    assert.equal(health.body.server, true);
    assert.equal(health.body.login, false);
  });

  it('has no login page', async () => {
    assert.equal((await request('GET', '/login')).status, 404);
  });

  it('gives each browser its own download queue', async () => {
    const alice = await newBrowser();
    const bob = await newBrowser();
    assert.notEqual(alice.Cookie, bob.Cookie);

    const created = await request('POST', '/api/jobs', alice, { url: 'fake:1', format: 'audio' });
    assert.equal(created.status, 202);
    const { id } = created.body;

    assert.ok((await request('GET', '/api/jobs', alice)).body.some((job) => job.id === id));
    assert.deepEqual((await request('GET', '/api/jobs', bob)).body, []);
    assert.equal((await request('GET', `/api/jobs/${id}/file`, bob)).status, 404);
    assert.equal((await request('DELETE', `/api/jobs/${id}`, bob)).status, 404);
    assert.equal((await request('DELETE', `/api/jobs/${id}`, alice)).status, 204);
  });

  it('still refuses cross-site requests', async () => {
    assert.equal((await request('GET', '/api/health', { Origin: 'https://evil.example' })).status, 403);
  });
});
