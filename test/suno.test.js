import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decryptSunoAudio } from '../src/providers/suno/decryptor.js';

const SONG_ID = '12e9e3a6-d0fa-4bdb-8a2b-5bb1766113e7';
const RIGHTS_URL = 'https://studio-api-prod.suno.com/api/mango/rights';
const AUDIO_URL = `https://d2lwuy8qc234o3.cloudfront.net/1/clip/${SONG_ID}.m4a`;

function box(type, payload) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(header.length + payload.length);
  header.write(type, 4, 4, 'ascii');
  return Buffer.concat([header, payload]);
}

// A small ISO BMFF fixture with a final partial AES block. Real crypto, no real song.
const M4A = Buffer.concat([
  box('ftyp', Buffer.from('4d344120000000004d34412069736f6d', 'hex')),
  box('mdat', Buffer.from('offline-audio')),
]);

async function encryptedFixture({ plaintext = M4A, contentId = SONG_ID, ivBytes = 16 } = {}) {
  const glt = 'offline-test-guest-token';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(glt));
  const wrappingKey = await crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt']);
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(ivBytes));

  async function wrap(bytes) {
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({
      name: 'AES-GCM', iv: nonce, additionalData: new TextEncoder().encode(contentId),
    }, wrappingKey, bytes);
    return Buffer.concat([Buffer.from(nonce), Buffer.from(ciphertext)]).toString('base64url');
  }

  const rights = { glt, key: await wrap(rawKey), iv: await wrap(iv) };
  const contentKey = await crypto.subtle.importKey('raw', rawKey, 'AES-CTR', false, ['encrypt']);
  const encrypted = ivBytes === 16
    ? await crypto.subtle.encrypt({ name: 'AES-CTR', counter: iv, length: 128 }, contentKey, plaintext)
    : new ArrayBuffer(0);
  return { rights, encrypted: Buffer.from(encrypted), plaintext };
}

function requestUrl(input) {
  return typeof input === 'string' || input instanceof URL ? String(input) : input.url;
}

function mockFixtureFetch(t, fixture) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = requestUrl(input);
    calls.push({ url, init });
    if (url === RIGHTS_URL) return Response.json(fixture.rights);
    if (url === AUDIO_URL) return new Response(fixture.encrypted, { headers: { 'Content-Type': 'audio/mp4' } });
    assert.fail(`Unexpected network request: ${url}`);
  });
  return calls;
}

describe('Suno audio decryption', { concurrency: false }, () => {
  it('unwraps the rights and decrypts every byte, including the final partial block', async (t) => {
    const fixture = await encryptedFixture();
    assert.notEqual(fixture.plaintext.length % 16, 0);
    const calls = mockFixtureFetch(t, fixture);

    assert.deepEqual(await decryptSunoAudio(SONG_ID), fixture.plaintext);
    assert.deepEqual(calls.map(({ url }) => url), [RIGHTS_URL, AUDIO_URL]);
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(new Headers(calls[0].init.headers).get('Origin'), 'https://suno.com');
    assert.equal(new Headers(calls[0].init.headers).has('Authorization'), false);
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      content_params: { content_id: SONG_ID, content_type: 'clip' },
    });
  });

  it('allows an injected rights transport without sending authorization to the CDN', async (t) => {
    const fixture = await encryptedFixture();
    const calls = [];
    const access = {
      async request(url, init) {
        calls.push({ url: String(url), init });
        return Response.json(fixture.rights);
      },
    };
    const fetchCalls = [];
    t.mock.method(globalThis, 'fetch', async (input, init) => {
      const url = requestUrl(input);
      fetchCalls.push(url);
      assert.equal(url, AUDIO_URL);
      assert.equal(new Headers(init?.headers).has('Authorization'), false);
      return new Response(fixture.encrypted);
    });

    assert.deepEqual(await decryptSunoAudio(SONG_ID, { access }), fixture.plaintext);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, RIGHTS_URL);
    assert.equal(calls[0].init.method, 'POST');
    assert.deepEqual(fetchCalls, [AUDIO_URL]);
  });

  it('rejects content whose decryption returns HTML instead of an M4A container', async (t) => {
    const fixture = await encryptedFixture({ plaintext: Buffer.from('<html>upstream error page</html>') });
    mockFixtureFetch(t, fixture);
    await assert.rejects(decryptSunoAudio(SONG_ID), {
      status: 502, code: 'SUNO_INVALID_AUDIO',
    });
  });

  it('rejects a wrapped key authenticated for another song before requesting the audio', async (t) => {
    const fixture = await encryptedFixture({ contentId: '11111111-1111-1111-1111-111111111111' });
    const calls = mockFixtureFetch(t, fixture);
    await assert.rejects(decryptSunoAudio(SONG_ID), {
      status: 502, code: 'SUNO_DECRYPT_FAILED',
    });
    assert.deepEqual(calls.map(({ url }) => url), [RIGHTS_URL]);
  });

  it('rejects an unwrapped IV of the wrong length before requesting the audio', async (t) => {
    const fixture = await encryptedFixture({ ivBytes: 8 });
    const calls = mockFixtureFetch(t, fixture);
    await assert.rejects(decryptSunoAudio(SONG_ID), {
      status: 502, code: 'SUNO_DECRYPT_FAILED',
    });
    assert.deepEqual(calls.map(({ url }) => url), [RIGHTS_URL]);
  });

  for (const status of [400, 404]) {
    it(`reports unavailable music on rights HTTP ${status}`, async (t) => {
      t.mock.method(globalThis, 'fetch', async () => new Response('', { status }));
      await assert.rejects(decryptSunoAudio(SONG_ID), (error) => (
        error.status === 404 && /não encontrada|privada/i.test(error.message)
      ));
    });
  }

  for (const status of [401, 403]) {
    it(`distinguishes authorization failure from missing music on rights HTTP ${status}`, async (t) => {
      t.mock.method(globalThis, 'fetch', async () => new Response('', { status }));
      await assert.rejects(decryptSunoAudio(SONG_ID), (error) => (
        error.code === 'SUNO_ACCESS_DENIED' && error.status === 502
      ));
    });
  }

  it('reports an invalid rights JSON response as an upstream failure', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response('<html>verification page</html>'));
    await assert.rejects(decryptSunoAudio(SONG_ID), (error) => error.status === 502);
  });
});
