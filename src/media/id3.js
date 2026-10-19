import { createReadStream, createWriteStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/*
 * Minimal ID3v2.3 writer.
 *
 * FFmpeg stores lyrics as a custom TXXX frame, which phones and iTunes
 * ignore, so MP3s are encoded without tags and this module writes proper
 * ones: title, artist, album, genre, comment, lyrics (USLT) and cover (APIC).
 */

const ENCODING_LATIN1 = 0x00;
const ENCODING_UTF16 = 0x01;
const PICTURE_FRONT_COVER = 0x03;
const UTF16_BOM = Buffer.from([0xff, 0xfe]);
const UTF16_TERMINATOR = Buffer.alloc(2);

/**
 * @param {object} tags
 * @param {string} [tags.title]
 * @param {string} [tags.artist]
 * @param {string} [tags.album]
 * @param {string} [tags.genre]
 * @param {string} [tags.comment]
 * @param {string} [tags.lyrics]
 * @param {Buffer} [tags.cover] JPEG bytes
 * @returns {Buffer} a complete ID3v2.3 tag, ready to prepend to MP3 audio
 */
export function buildId3Tag({ title, artist, album, genre, comment, lyrics, cover } = {}) {
  const frames = [
    textFrame('TIT2', title),
    textFrame('TPE1', artist),
    textFrame('TALB', album),
    textFrame('TCON', genre),
    describedTextFrame('COMM', comment),
    describedTextFrame('USLT', lyrics),
    coverFrame(cover),
  ].filter(Boolean);

  const body = Buffer.concat(frames);
  const header = Buffer.concat([
    Buffer.from('ID3'),
    Buffer.from([3, 0, 0]), // version 2.3.0, no flags
    syncSafe(body.length),
  ]);
  return Buffer.concat([header, body]);
}

/** Writes `tags` followed by the untagged MP3 at `mp3Path` into `outputPath`. */
export async function writeTaggedMp3(mp3Path, outputPath, tags) {
  await writeFile(outputPath, buildId3Tag(tags));
  await pipeline(createReadStream(mp3Path), createWriteStream(outputPath, { flags: 'a' }));
}

function frame(id, payload) {
  const header = Buffer.alloc(10);
  header.write(id, 0, 'latin1');
  header.writeUInt32BE(payload.length, 4); // v2.3 frame sizes are plain 32-bit
  return Buffer.concat([header, payload]);
}

function textFrame(id, text) {
  if (!text) return null;
  return frame(id, Buffer.concat([Buffer.from([ENCODING_UTF16]), utf16(text)]));
}

/** COMM and USLT share a layout: encoding, language, short description, text. */
function describedTextFrame(id, text) {
  if (!text) return null;
  return frame(id, Buffer.concat([
    Buffer.from([ENCODING_UTF16]),
    Buffer.from('und', 'latin1'), // ISO 639-2 "undetermined"
    UTF16_BOM, UTF16_TERMINATOR, // empty description
    utf16(text),
  ]));
}

function coverFrame(jpeg) {
  if (!jpeg?.length) return null;
  return frame('APIC', Buffer.concat([
    Buffer.from([ENCODING_LATIN1]),
    Buffer.from('image/jpeg\0', 'latin1'),
    Buffer.from([PICTURE_FRONT_COVER]),
    Buffer.from([0]), // empty description
    jpeg,
  ]));
}

function utf16(text) {
  return Buffer.concat([UTF16_BOM, Buffer.from(String(text), 'utf16le')]);
}

/** The tag header stores its size in 4 bytes of 7 bits each. */
function syncSafe(size) {
  return Buffer.from([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);
}
