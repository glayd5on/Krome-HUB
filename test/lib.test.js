import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildFileName, sectionTag, toSafeFileName } from '../src/lib/filenames.js';
import { TtlCache } from '../src/lib/TtlCache.js';
import { TransferProgress } from '../src/media/ytDlp.js';

describe('file names', () => {
  it('removes characters Windows forbids but keeps Unicode', () => {
    assert.equal(toSafeFileName('AC/DC: "Back" <In> Black?'), 'AC DC Back In Black');
    assert.equal(toSafeFileName('夜に駆ける 🎵'), '夜に駆ける 🎵');
    assert.equal(toSafeFileName('CON'), '_CON');
    assert.equal(toSafeFileName('...'), 'krome');
  });

  it('never cuts an emoji in half', () => {
    const name = toSafeFileName('🎵'.repeat(10), { maxLength: 3 });
    assert.equal(name, '🎵🎵🎵');
  });

  it('builds "Title - Author (tags).ext"', () => {
    assert.equal(
      buildFileName({ title: 'Faded', author: 'Alan Walker', tags: ['1080p', null, 'H.264'], extension: 'mp4' }),
      'Faded - Alan Walker (1080p) (H.264).mp4',
    );
  });

  it('labels trims without colons', () => {
    assert.equal(sectionTag({ start: 65, end: 3725 }), 'trecho 1m05s-1h02m05s');
    assert.equal(sectionTag({ start: 5, end: null }), 'trecho 0m05s-fim');
    assert.equal(sectionTag(null), null);
  });
});

describe('TtlCache', () => {
  it('shares one computation between concurrent callers', async () => {
    const cache = new TtlCache({ ttlMs: 1000 });
    let calls = 0;
    const create = async () => { calls += 1; return 'value'; };

    const results = await Promise.all([cache.getOrCreate('key', create), cache.getOrCreate('key', create)]);
    assert.deepEqual(results, ['value', 'value']);
    assert.equal(calls, 1);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache({ ttlMs: 1000 });
    await assert.rejects(cache.getOrCreate('key', async () => { throw new Error('boom'); }));
    assert.equal(await cache.getOrCreate('key', async () => 'ok'), 'ok');
  });

  it('evicts the least recently used entry', () => {
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a');
    cache.set('c', 3);
    assert.equal(cache.get('b'), undefined);
    assert.equal(cache.get('a'), 1);
  });

  it('expires entries', () => {
    const cache = new TtlCache({ ttlMs: -1 });
    cache.set('a', 1);
    assert.equal(cache.get('a'), undefined);
  });
});

describe('TransferProgress', () => {
  it('weights video and audio streams by size', () => {
    const progress = new TransferProgress();
    progress.expect([{ format_id: '401', filesize: 900 }, { format_id: '140', filesize_approx: 100 }]);

    assert.equal(progress.update('401 450 900 100').fraction, 0.45);
    const done = progress.update('140 100 100 50');
    assert.equal(done.fraction, 0.55);
    assert.equal(done.eta, 9); // 450 bytes left at 50 B/s
  });

  it('learns the size from the first line when nothing was announced', () => {
    const progress = new TransferProgress();
    assert.equal(progress.update('3 25 100 NA').fraction, 0.25);
    assert.equal(progress.update('3 25 100 NA').speed, null);
  });
});
