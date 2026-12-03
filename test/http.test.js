import assert from 'node:assert/strict';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { badRequest } from '../src/http/errors.js';
import { JobQueue } from '../src/jobs/JobQueue.js';

const AUDIO = Buffer.from('0123456789');

/** One fake platform that owns `fake:` links, so no network is involved. */
function fakeProviders() {
  const provider = {
    id: 'suno',
    label: 'Fake',
    formats: ['audio', 'slow', 'video'],
    supportsSections: false,
    normalizeUrl: (input) => (String(input ?? '').startsWith('fake:') ? String(input) : null),
    resolve: async (url) => ({ provider: 'suno', url, title: 'Faixa' }),
    loadAudio: async () => AUDIO,
    async download(url, { format }, task) {
      if (format === 'slow') {
        await new Promise((resolve, reject) => task.signal.addEventListener('abort', () => reject(task.signal.reason)));
      }
      task.describe({ title: 'Canção ✨' });
      if (format === 'video') {
        const filePath = task.file('video.mp4');
        await writeFile(filePath, AUDIO);
        return { filePath, fileName: 'Vídeo.mp4' };
      }
      const filePath = task.file('out.txt');
      await writeFile(filePath, 'conteúdo');
      return { filePath, fileName: 'Canção ✨.txt' };
    },
  };

  return {
    get: () => provider,
    match(input) {
      const url = provider.normalizeUrl(input);
      if (!url) throw badRequest('Link não reconhecido.');
      return { provider, url };
    },
  };
}

let server;
let port;
let workRoot;

before(async () => {
  workRoot = await mkdtemp(path.join(os.tmpdir(), 'krome-http-'));
  const jobs = await JobQueue.create({ workRoot, concurrency: 2 });
  const app = createApp({
    providers: fakeProviders(),
    jobs,
    tools: { ffmpeg: 'test', ytDlp: 'test' },
    instagramCookies: { status: async () => ({ configured: false }) },
    host: '127.0.0.1',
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

/** Raw HTTP so tests can forge Host/Origin headers, which fetch() forbids. */
function request(method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: urlPath,
      headers: {
        Host: `localhost:${port}`,
        ...(payload && { 'Content-Type': 'application/json' }),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        const isJson = res.headers['content-type']?.includes('json');
        resolve({ status: res.statusCode, headers: res.headers, body: isJson ? JSON.parse(raw) : raw });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function waitForStatus(id, status) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const { body } = await request('GET', '/api/jobs');
    if (body.find((job) => job.id === id)?.status === status) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`job ${id} never reached "${status}"`);
}

describe('local-only guard', () => {
  it('refuses requests addressed to another host (DNS rebinding)', async () => {
    const { status } = await request('GET', '/api/health', { headers: { Host: `evil.example:${port}` } });
    assert.equal(status, 403);
  });

  it('refuses cross-site requests', async () => {
    const { status } = await request('POST', '/api/resolve', {
      headers: { Origin: 'https://evil.example' },
      body: { url: 'fake:1' },
    });
    assert.equal(status, 403);
  });

  it('accepts the page it served', async () => {
    const { status } = await request('GET', '/api/health', { headers: { Origin: `http://localhost:${port}` } });
    assert.equal(status, 200);
  });
});

describe('API', () => {
  it('resolves links and explains unknown ones', async () => {
    assert.equal((await request('POST', '/api/resolve', { body: { url: 'fake:1' } })).body.title, 'Faixa');

    const unknown = await request('POST', '/api/resolve', { body: { url: 'https://example.com' } });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.body.error, 'Link não reconhecido.');
  });

  it('validates download options', async () => {
    const badFormat = await request('POST', '/api/jobs', { body: { url: 'fake:1', format: 'exe' } });
    assert.equal(badFormat.status, 400);

    const trim = await request('POST', '/api/jobs', { body: { url: 'fake:1', format: 'audio', start: '5' } });
    assert.equal(trim.status, 400);
    assert.match(trim.body.error, /trecho/);
  });

  it('runs a download end to end with a Unicode file name', async () => {
    const created = await request('POST', '/api/jobs', { body: { url: 'fake:1', format: 'audio' } });
    assert.equal(created.status, 202);
    await waitForStatus(created.body.id, 'done');

    const file = await request('GET', `/api/jobs/${created.body.id}/file`);
    assert.equal(file.status, 200);
    assert.equal(file.body.toString(), 'conteúdo');
    assert.match(file.headers['content-disposition'], /filename\*=UTF-8''Can%C3%A7%C3%A3o/);

    assert.equal((await request('DELETE', `/api/jobs/${created.body.id}`)).status, 204);
    assert.equal((await request('GET', `/api/jobs/${created.body.id}/file`)).status, 404);
  });

  it('streams a ready MP4 inline with byte ranges and preserves the download link', async () => {
    const { body: job } = await request('POST', '/api/jobs', { body: { url: 'fake:1', format: 'video' } });
    await waitForStatus(job.id, 'done');
    const video = await request('GET', `/api/jobs/${job.id}/player`, { headers: { Range: 'bytes=2-5' } });
    assert.equal(video.status, 206);
    assert.equal(video.body.toString(), '2345');
    assert.equal(video.headers['content-type'], 'video/mp4');
    assert.match(video.headers['content-disposition'], /^inline;/);
    const saved = await request('GET', `/api/jobs/${job.id}/file`);
    assert.deepEqual(saved.body, AUDIO);
    assert.match(saved.headers['content-disposition'], /^attachment;/);
    await request('DELETE', `/api/jobs/${job.id}`);
    assert.equal((await request('GET', `/api/jobs/${job.id}/player`)).status, 404);
  });

  it('cancels a running download', async () => {
    const created = await request('POST', '/api/jobs', { body: { url: 'fake:1', format: 'slow' } });
    await waitForStatus(created.body.id, 'running');

    assert.equal((await request('DELETE', `/api/jobs/${created.body.id}`)).status, 204);
    const { body } = await request('GET', '/api/jobs');
    assert.ok(!body.some((job) => job.id === created.body.id));
  });

  it('serves byte ranges of the Suno preview', async () => {
    const suffix = await request('GET', '/api/suno/x/stream', { headers: { Range: 'bytes=-3' } });
    assert.equal(suffix.status, 206);
    assert.equal(suffix.body.toString(), '789');
    assert.equal(suffix.headers['content-range'], 'bytes 7-9/10');

    const outOfRange = await request('GET', '/api/suno/x/stream', { headers: { Range: 'bytes=100-' } });
    assert.equal(outOfRange.status, 416);

    const whole = await request('GET', '/api/suno/x/stream');
    assert.equal(whole.status, 200);
    assert.equal(whole.body.length, 10);
  });

  it('answers unknown API routes with JSON', async () => {
    const { status, body } = await request('GET', '/api/nope');
    assert.equal(status, 404);
    assert.equal(body.error, 'Rota não encontrada.');
  });
});
