import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fetchSongMetadata } from '../src/providers/suno/metadata.js';

const SONG_ID = '12e9e3a6-d0fa-4bdb-8a2b-5bb1766113e7';
const OTHER_ID = '11111111-1111-1111-1111-111111111111';
const PAGE_URL = `https://suno.com/song/${SONG_ID}`;
const CLIP_URL = `https://studio-api-prod.suno.com/api/clip/${SONG_ID}`;
const SONG = {
  id: SONG_ID,
  entity_type: 'song_schema',
  title: 'Calm Clarity',
  display_name: 'editorkrome',
  handle: 'editorkrome',
  major_model_version: 'v6',
  metadata: { duration: 100, tags: 'ambient, piano', prompt: 'First "line" }\nSecond [chorus]' },
};

function songQuery(data, clipId = SONG_ID) {
  return {
    queryKey: [{ scope: 'clips', entity: 'clips', clipId }],
    state: { status: 'success', data },
  };
}

function page(...payloads) {
  const scripts = payloads.map((payload) => (
    `<script>self.__next_f.push([1,${JSON.stringify(payload)}])</script>`
  )).join('');
  // Keep the page above the direct-fetch size threshold without using a real page dump.
  return `<html><head><title>Suno</title></head><body>${scripts}<!--${'.'.repeat(500)}--></body></html>`;
}

function mockPage(t, html) {
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    if (url === PAGE_URL) return new Response(html, { headers: { 'Content-Type': 'text/html' } });
    if (url === CLIP_URL) return new Response('{}', { status: 404 });
    assert.equal(url, `https://cdn1.suno.ai/${SONG_ID}.mp4`);
    assert.equal(init.method, 'HEAD');
    return new Response('', { status: 404 });
  });
}

function assertSong(song) {
  assert.equal(song.id, SONG_ID);
  assert.equal(song.title, SONG.title);
  assert.equal(song.author, SONG.display_name);
  assert.equal(song.authorHandle, SONG.handle);
  assert.equal(song.duration, 100);
  assert.deepEqual(song.tags, ['ambient', 'piano']);
  assert.equal(song.lyrics, SONG.metadata.prompt);
  assert.equal(song.modelVersion, 'v6');
}

describe('Suno page metadata', { concurrency: false }, () => {
  it('reads the requested song from its dehydrated query cache', async (t) => {
    mockPage(t, page(`43:${JSON.stringify(['$', 'Page', null, {
      dehydratedState: { queries: [songQuery(SONG)] },
    }])}\n`));
    assertSong(await fetchSongMetadata(SONG_ID));
  });

  it('joins Flight chunks split inside a query and resolves numbered data records', async (t) => {
    const payload = [
      `0:${JSON.stringify({ queries: [{ queryKey: '$L1', state: '$2' }] })}`,
      `1:${JSON.stringify([{ scope: 'clips', entity: 'clips', clipId: SONG_ID }])}`,
      `2:${JSON.stringify({ status: 'success', data: '$3' })}`,
      `3:${JSON.stringify({ ...SONG, metadata: '$4' })}`,
      `4:${JSON.stringify(SONG.metadata)}`,
      '',
    ].join('\n');
    const split = payload.indexOf('duration') + 3;
    mockPage(t, page(payload.slice(0, split), payload.slice(split)));
    assertSong(await fetchSongMetadata(SONG_ID));
  });

  it('keeps legacy clip support and ignores a different clip in the same record', async (t) => {
    const payload = {
      requestedId: SONG_ID,
      recommendations: [{ clip: { ...SONG, id: OTHER_ID, title: 'Different song' } }],
      songPage: { clip: SONG },
    };
    mockPage(t, page(`0:${JSON.stringify(payload)}\n`));
    assertSong(await fetchSongMetadata(SONG_ID));
  });

  it('does not accept query data whose identity differs from the query or requested song', async (t) => {
    mockPage(t, page(`0:${JSON.stringify({ queries: [
      songQuery(SONG, OTHER_ID),
      songQuery({ ...SONG, id: OTHER_ID }),
      songQuery({ ...SONG, entity_type: 'profile_schema' }),
    ] })}\n`));
    await assert.rejects(fetchSongMetadata(SONG_ID), { status: 404 });
  });

  it('continues after a malformed Flight record', async (t) => {
    mockPage(t, page(`0:{invalid JSON}\n1:${JSON.stringify({ clip: SONG })}\n`));
    assertSong(await fetchSongMetadata(SONG_ID));
  });

  it('rejects a generic Suno page with no matching song data', async (t) => {
    mockPage(t, page());
    await assert.rejects(fetchSongMetadata(SONG_ID), { status: 404 });
  });

  it('uses the official public clip API when the song page is blocked, without opening or verifying a session', async (t) => {
    const requested = [];
    t.mock.method(globalThis, 'fetch', async (input, init) => {
      const url = String(input);
      requested.push(url);
      if (url === PAGE_URL) return new Response('<title>Access Denied</title>', { status: 403 });
      if (url === CLIP_URL) {
        const headers = new Headers(init.headers);
        assert.equal(headers.get('Authorization'), null);
        assert.equal(headers.get('Origin'), 'https://suno.com');
        assert.equal(headers.get('Accept'), 'application/json');
        return Response.json(SONG);
      }
      assert.equal(url, `https://cdn1.suno.ai/${SONG_ID}.mp4`);
      assert.equal(init.method, 'HEAD');
      return new Response('', { status: 404 });
    });
    assertSong(await fetchSongMetadata(SONG_ID));
    assert.deepEqual(requested, [PAGE_URL, CLIP_URL, `https://cdn1.suno.ai/${SONG_ID}.mp4`]);
  });

  it('rejects malformed or mismatched records from the public API', async (t) => {
    let record;
    t.mock.method(globalThis, 'fetch', async (input) => {
      if (String(input) === PAGE_URL) return new Response(page());
      assert.equal(String(input), CLIP_URL);
      return Response.json(record);
    });
    for (record of [{}, { ...SONG, id: OTHER_ID }, { ...SONG, entity_type: 'profile_schema' }]) {
      await assert.rejects(fetchSongMetadata(SONG_ID), { status: 502 });
    }
  });

  it('reports a public API failure locally and never falls back to a third-party service', async (t) => {
    const requested = [];
    t.mock.method(globalThis, 'fetch', async (input) => {
      requested.push(String(input));
      if (String(input) === PAGE_URL) return new Response('', { status: 503 });
      assert.equal(String(input), CLIP_URL);
      return new Response('{}', { status: 503 });
    });
    await assert.rejects(fetchSongMetadata(SONG_ID), (error) => error.status === 502 && /público.*HTTP 503/.test(error.message));
    assert.deepEqual(requested, [PAGE_URL, CLIP_URL]);
  });
});
