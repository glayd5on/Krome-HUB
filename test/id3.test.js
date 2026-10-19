import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { buildId3Tag, writeTaggedMp3 } from '../src/media/id3.js';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('buildId3Tag', () => {
  it('writes an ID3v2.3 header with a sync-safe size', () => {
    const tag = buildId3Tag({ title: 'Olá' });
    assert.equal(tag.subarray(0, 3).toString(), 'ID3');
    assert.equal(tag[3], 3);

    const [a, b, c, d] = tag.subarray(6, 10);
    assert.ok([a, b, c, d].every((byte) => byte < 0x80));
    assert.equal((a << 21) | (b << 14) | (c << 7) | d, tag.length - 10);
  });

  it('skips empty fields', () => {
    assert.equal(buildId3Tag({}).length, 10);
  });
});

describe('writeTaggedMp3', { skip: !hasFfmpeg && 'ffmpeg não instalado' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'krome-id3-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('produces tags that players (and ffprobe) read, including lyrics', async () => {
    const raw = path.join(dir, 'raw.mp3');
    const output = path.join(dir, 'tagged.mp3');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-id3v2_version', '0', '-y', raw]);

    await writeTaggedMp3(raw, output, {
      title: 'Música ✨',
      artist: 'Krome',
      album: 'Suno AI',
      lyrics: '[Verse]\nこんにちは',
    });

    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', output]));
    const tags = probe.format.tags;
    assert.equal(tags.title, 'Música ✨');
    assert.equal(tags.artist, 'Krome');
    assert.equal(tags.album, 'Suno AI');
    assert.equal(tags['lyrics-und'], '[Verse]\nこんにちは');
  });
});
