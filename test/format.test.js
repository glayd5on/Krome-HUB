import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeSection, formatTimecode, parseSection, parseTimecode, resolutionLabel } from '../shared/format.js';

describe('parseTimecode', () => {
  it('accepts seconds, m:ss and h:mm:ss', () => {
    assert.equal(parseTimecode('75'), 75);
    assert.equal(parseTimecode('1:15'), 75);
    assert.equal(parseTimecode('1:02:03'), 3723);
    assert.equal(parseTimecode('0:01,5'), 1.5);
  });

  it('treats blank input as "not set"', () => {
    assert.equal(parseTimecode(''), null);
    assert.equal(parseTimecode('   '), null);
    assert.equal(parseTimecode(undefined), null);
  });

  it('rejects malformed times', () => {
    for (const bad of ['1:75', 'abc', '1::2', '1:2:3:4', '-5']) {
      assert.throws(() => parseTimecode(bad), RangeError, bad);
    }
  });
});

describe('parseSection', () => {
  it('returns null when nothing is trimmed', () => {
    assert.equal(parseSection({}), null);
    assert.equal(parseSection({ start: '0', end: '' }), null);
  });

  it('defaults the start to 0 and the end to "until the end"', () => {
    assert.deepEqual(parseSection({ end: '10' }), { start: 0, end: 10 });
    assert.deepEqual(parseSection({ start: '1:00' }), { start: 60, end: null });
  });

  it('requires the end to come after the start', () => {
    assert.throws(() => parseSection({ start: '1:30', end: '1:00' }), /depois do início/);
  });
});

describe('formatting', () => {
  it('formats timecodes', () => {
    assert.equal(formatTimecode(5), '0:05');
    assert.equal(formatTimecode(3723), '1:02:03');
  });

  it('describes sections', () => {
    assert.equal(describeSection({ start: 5, end: 9 }), '0:05 – 0:09');
    assert.equal(describeSection({ start: 60, end: null }), '1:00 até o fim');
  });

  it('labels resolutions by their short side', () => {
    assert.equal(resolutionLabel(3840, 2160), '4K');
    assert.equal(resolutionLabel(1920, 1080), '1080p');
    assert.equal(resolutionLabel(720, 1280), '720p'); // vertical video
    assert.equal(resolutionLabel(null, null), null);
  });
});
