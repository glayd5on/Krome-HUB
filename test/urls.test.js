import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { instagram } from '../src/providers/media/instagram.js';
import { pinterest } from '../src/providers/media/pinterest.js';
import { tiktok } from '../src/providers/media/tiktok.js';
import { youtube } from '../src/providers/media/youtube.js';
import { normalizeSunoUrl, songIdOf } from '../src/providers/suno/urls.js';

const SONG_ID = '20f569e1-fb1b-4b4e-af8e-8518ffb5837a';

describe('Suno links', () => {
  it('normalises song, hook and bare-id links', () => {
    const expected = `https://suno.com/song/${SONG_ID}`;
    assert.equal(normalizeSunoUrl(`https://suno.com/song/${SONG_ID}?sh=abc`), expected);
    assert.equal(normalizeSunoUrl(`suno.com/hook/${SONG_ID}`), expected);
    assert.equal(normalizeSunoUrl(SONG_ID.toUpperCase()), expected);
    assert.equal(songIdOf(expected), SONG_ID);
  });

  it('keeps short links for later resolution', () => {
    assert.equal(normalizeSunoUrl('https://suno.com/s/kuuNnXWLBeiaN1wU'), 'https://suno.com/s/kuuNnXWLBeiaN1wU');
    assert.equal(songIdOf('https://suno.com/s/kuuNnXWLBeiaN1wU'), null);
  });

  it('ignores ids on other sites', () => {
    assert.equal(normalizeSunoUrl(`https://example.com/${SONG_ID}`), null);
  });
});

describe('YouTube links', () => {
  const canonical = 'https://www.youtube.com/watch?v=60ItHLz5WEA';

  it('normalises every common link shape', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=60ItHLz5WEA',
      'https://www.youtube.com/watch?list=PL1&v=60ItHLz5WEA&t=30',
      'youtu.be/60ItHLz5WEA?si=xyz',
      'https://m.youtube.com/watch?v=60ItHLz5WEA',
      'https://music.youtube.com/watch?v=60ItHLz5WEA',
      'https://www.youtube.com/shorts/60ItHLz5WEA',
      'https://www.youtube.com/live/60ItHLz5WEA',
      'https://www.youtube-nocookie.com/embed/60ItHLz5WEA',
    ]) {
      assert.equal(youtube.normalizeUrl(link), canonical, link);
    }
  });

  it('rejects channels and look-alike hosts', () => {
    assert.equal(youtube.normalizeUrl('https://www.youtube.com/@BlenderOfficial'), null);
    assert.equal(youtube.normalizeUrl('https://notyoutube.com/watch?v=60ItHLz5WEA'), null);
  });
});

describe('Instagram links', () => {
  it('normalises reels, posts and profile-prefixed links', () => {
    assert.equal(instagram.normalizeUrl('https://www.instagram.com/maumeirelles/reel/DdCyg1CRBoz/'), 'https://www.instagram.com/reel/DdCyg1CRBoz/');
    assert.equal(instagram.normalizeUrl('instagram.com/reels/DdCyg1CRBoz?igsh=1'), 'https://www.instagram.com/reel/DdCyg1CRBoz/');
    assert.equal(instagram.normalizeUrl('https://www.instagram.com/p/ABC123/'), 'https://www.instagram.com/p/ABC123/');
  });

  it('keeps share links so they can be expanded', () => {
    assert.equal(instagram.normalizeUrl('https://www.instagram.com/share/reel/BAxyz'), 'https://www.instagram.com/share/reel/BAxyz');
  });

  it('rejects profiles', () => {
    assert.equal(instagram.normalizeUrl('https://www.instagram.com/maumeirelles/'), null);
  });
});

describe('TikTok links', () => {
  it('normalises video links and keeps short links', () => {
    assert.equal(tiktok.normalizeUrl('https://www.tiktok.com/@some.user/video/7106594312292453675?lang=pt'), 'https://www.tiktok.com/@some.user/video/7106594312292453675');
    assert.equal(tiktok.normalizeUrl('https://vm.tiktok.com/ZMabc123/'), 'https://vm.tiktok.com/ZMabc123/');
    assert.equal(tiktok.normalizeUrl('https://www.tiktok.com/t/ZTabc123/'), 'https://www.tiktok.com/t/ZTabc123/');
  });

  it('rejects profiles', () => {
    assert.equal(tiktok.normalizeUrl('https://www.tiktok.com/@some.user'), null);
  });
});

describe('Pinterest links', () => {
  const canonical = 'https://www.pinterest.com/pin/664281013778109217/';

  it('normalises individual Pins and keeps short links', () => {
    assert.equal(pinterest.normalizeUrl('br.pinterest.com/pin/664281013778109217/?tracking=1'), canonical);
    assert.equal(pinterest.normalizeUrl('https://www.pinterest.ca/pin/origami--664281013778109217/'), canonical);
    assert.equal(pinterest.normalizeUrl('https://www.pinterest.com/pin/664281013778109217/sent/?tracking=1'), canonical);
    assert.equal(pinterest.normalizeUrl('https://pin.it/abcD12/?tracking=1'), 'https://pin.it/abcD12');
    assert.equal(pinterest.normalizeUrl('https://www.pinterest.com/user/board/'), null);
    assert.equal(pinterest.normalizeUrl('https://pinterest.com.example.com/pin/664281013778109217/'), null);
  });

  it('expands a short link without following off-site redirects', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(options.redirect, 'manual');
      return Response.redirect(url.endsWith('/abcD12') ? canonical : 'https://example.com/pin/123/');
    });
    assert.equal(await pinterest.expandUrl(canonical), canonical);
    assert.equal(await pinterest.expandUrl('https://pin.it/abcD12'), canonical);
    await assert.rejects(pinterest.expandUrl('https://pin.it/other'), /link curto/);
    assert.equal(fetch.mock.callCount(), 2);
  });
});
